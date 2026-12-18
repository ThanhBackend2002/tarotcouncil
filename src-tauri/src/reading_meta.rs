//! Ghim / thẻ (tag) / ghi chú riêng theo `reading_id` (plan v5 §79, M14).
//!
//! - **Tách khỏi schema lượt đọc**: `reading_meta/{uuid}.json`, KHÔNG nằm trong `readings/{id}.json`,
//!   KHÔNG vào FTS, prompt, log hay xuất Markdown/PNG → ghi chú không bao giờ rời máy qua đường đó.
//! - **Riêng tư**: file `0o600`, thư mục `0o700` (Unix; Windows dùng ACL per-user của `%APPDATA%`).
//!   Chỉ log `id`, tuyệt đối không log nội dung. Giới hạn: *không mã hoá* ở đĩa.
//! - **Bền**: ghi atomic (tmp + fsync + rename). File hỏng → coi như trống (không panic, không chặn UI).
//!   Meta rỗng (không ghim, không thẻ, không ghi chú) → xoá file, không để lại file rỗng.
//! - **Xoá cùng lượt**: `Journal::delete` xoá meta dưới cùng 1 mutex với `set_meta` (không thể tạo
//!   lại meta mồ côi khi đang xoá); `Journal::sync` dọn meta mồ côi + file tmp cũ khi khởi động.
//!
//! Mọi hàm là **blocking**; lệnh Tauri ở cuối file chạy qua `spawn_blocking`.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

use crate::journal::{Journal, JournalError};
use crate::normalize::fold;
use crate::reading::ReadingSummary;
use crate::storage::{write_atomic, StorageError};
use crate::{run_blocking, AppState, CmdResult, CommandError};

pub const META_DIR: &str = "reading_meta";
pub const MAX_NOTE_CHARS: usize = 4000;
pub const MAX_TAGS: usize = 8;
pub const MAX_TAG_CHARS: usize = 24;
/// Trần số lượt trả về của `journal_overview`. Vượt trần → `truncated = true` để UI nói rõ.
pub const OVERVIEW_MAX: usize = 5000;
const STALE_TMP: Duration = Duration::from_secs(600);

#[derive(Debug, thiserror::Error)]
pub enum MetaError {
    #[error("{0}")]
    Invalid(String),
    #[error("lỗi I/O: {0}")]
    Io(#[from] io::Error),
    #[error("lỗi JSON: {0}")]
    Json(#[from] serde_json::Error),
    #[error("không tìm thấy lượt đọc {0}")]
    NotFound(Uuid),
}

impl From<MetaError> for CommandError {
    fn from(e: MetaError) -> Self {
        match e {
            MetaError::Invalid(m) => CommandError::Invalid(m),
            MetaError::Io(e) => CommandError::Storage(StorageError::Io(e)),
            MetaError::Json(e) => CommandError::Storage(StorageError::Json(e)),
            MetaError::NotFound(id) => CommandError::Storage(StorageError::NotFound(id)),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ReadingMeta {
    pub pinned: bool,
    pub tags: Vec<String>,
    pub notes: String,
    pub updated_at: Option<DateTime<Utc>>,
}

impl ReadingMeta {
    pub fn is_empty(&self) -> bool {
        !self.pinned && self.tags.is_empty() && self.notes.is_empty()
    }

    /// Văn bản đã bỏ dấu để tìm: ghi chú + thẻ.
    fn folded_text(&self) -> String {
        fold(&format!("{} {}", self.notes, self.tags.join(" "))).0
    }
}

/// Chỉ trường có mặt mới đổi. `tags` / `notes` thay toàn bộ giá trị cũ.
#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MetaPatch {
    pub pinned: Option<bool>,
    pub tags: Option<Vec<String>>,
    pub notes: Option<String>,
}

fn is_bad_ctrl(c: char) -> bool {
    c.is_control() && c != '\n' && c != '\t'
}

/// Chuẩn hoá + kiểm tra thẻ. Vượt giới hạn là lỗi (không âm thầm cắt dữ liệu người dùng).
pub fn clean_tags(tags: &[String]) -> Result<Vec<String>, MetaError> {
    let mut out: Vec<String> = Vec::new();
    let mut seen = HashSet::new();
    for raw in tags {
        let t = raw.chars().map(|c| if c.is_control() { ' ' } else { c }).collect::<String>();
        let t = t.split_whitespace().collect::<Vec<_>>().join(" ");
        let t = t.trim_start_matches('#').trim().to_owned();
        if t.is_empty() {
            continue;
        }
        let n = t.chars().count();
        if n > MAX_TAG_CHARS {
            return Err(MetaError::Invalid(format!("Thẻ “{t}” dài {n} ký tự — tối đa {MAX_TAG_CHARS}")));
        }
        if seen.insert(fold(&t).0) {
            out.push(t);
        }
    }
    if out.len() > MAX_TAGS {
        return Err(MetaError::Invalid(format!("Tối đa {MAX_TAGS} thẻ cho mỗi lượt đọc")));
    }
    Ok(out)
}

pub fn clean_notes(notes: &str) -> Result<String, MetaError> {
    let n: String = notes.replace("\r\n", "\n").replace('\r', "\n").chars().filter(|c| !is_bad_ctrl(*c)).collect();
    let n = n.trim_end().to_owned();
    let count = n.chars().count();
    if count > MAX_NOTE_CHARS {
        return Err(MetaError::Invalid(format!("Ghi chú dài {count} ký tự — tối đa {MAX_NOTE_CHARS}")));
    }
    Ok(n)
}

pub struct MetaStore {
    dir: PathBuf,
    lock: Mutex<()>,
}

impl MetaStore {
    pub fn new(root: &Path) -> Self {
        Self { dir: root.join(META_DIR), lock: Mutex::new(()) }
    }

    pub fn lock(&self) -> MutexGuard<'_, ()> {
        self.lock.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn path(&self, id: Uuid) -> PathBuf {
        // `id` là Uuid đã parse → không thể path traversal.
        self.dir.join(format!("{id}.json"))
    }

    fn ensure_dir(&self) -> io::Result<()> {
        fs::create_dir_all(&self.dir)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&self.dir, fs::Permissions::from_mode(0o700))?;
        }
        Ok(())
    }

    fn read_unlocked(&self, id: Uuid) -> Result<ReadingMeta, MetaError> {
        match fs::read(self.path(id)) {
            Ok(b) => serde_json::from_slice(&b).map_err(|_| MetaError::Invalid(
                "Không đọc được ghi chú cũ. Hãy sao lưu và khôi phục tệp trước khi sửa.".into(),
            )),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(ReadingMeta::default()),
            Err(e) => Err(e.into()),
        }
    }

    pub fn get_unlocked(&self, id: Uuid) -> ReadingMeta {
        self.read_unlocked(id).unwrap_or_else(|_| {
            log::warn!("không đọc được reading_meta {id}");
            ReadingMeta::default()
        })
    }

    pub fn put_unlocked(&self, id: Uuid, meta: &ReadingMeta) -> Result<(), MetaError> {
        if meta.is_empty() {
            self.remove_unlocked(id)?;
            return Ok(());
        }
        self.ensure_dir()?;
        write_atomic(&self.path(id), &serde_json::to_vec_pretty(meta)?, true)?;
        Ok(())
    }

    pub fn remove_unlocked(&self, id: Uuid) -> io::Result<bool> {
        match fs::remove_file(self.path(id)) {
            Ok(()) => Ok(true),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
            Err(e) => Err(e),
        }
    }

    /// Kiểm tra patch TRƯỚC khi ghi: patch sai thì không đổi gì.
    pub fn apply_unlocked(&self, id: Uuid, patch: MetaPatch) -> Result<ReadingMeta, MetaError> {
        let mut m = self.read_unlocked(id)?;
        if let Some(p) = patch.pinned {
            m.pinned = p;
        }
        if let Some(t) = &patch.tags {
            m.tags = clean_tags(t)?;
        }
        if let Some(n) = &patch.notes {
            m.notes = clean_notes(n)?;
        }
        m.updated_at = Some(Utc::now());
        self.put_unlocked(id, &m)?;
        Ok(if m.is_empty() { ReadingMeta::default() } else { m })
    }

    pub fn list_unlocked(&self) -> HashMap<Uuid, ReadingMeta> {
        let mut out = HashMap::new();
        let Ok(entries) = fs::read_dir(&self.dir) else { return out };
        for path in entries.filter_map(|e| e.ok().map(|e| e.path())) {
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            let Some(id) = path.file_stem().and_then(|s| s.to_str()).and_then(|s| Uuid::parse_str(s).ok()) else { continue };
            let m = self.get_unlocked(id);
            if !m.is_empty() {
                out.insert(id, m);
            }
        }
        out
    }

    /// Xoá meta của lượt không còn tồn tại + file tmp bỏ dở (>10 phút). Trả số file đã xoá.
    pub fn prune(&self, reading_exists: impl Fn(Uuid) -> bool) -> usize {
        let _g = self.lock();
        let Ok(entries) = fs::read_dir(&self.dir) else { return 0 };
        let mut n = 0;
        for path in entries.filter_map(|e| e.ok().map(|e| e.path())) {
            let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
            let remove = if ext == "json" {
                match path.file_stem().and_then(|s| s.to_str()).and_then(|s| Uuid::parse_str(s).ok()) {
                    Some(id) => !reading_exists(id),
                    None => false,
                }
            } else if ext.starts_with("tmp-") {
                fs::metadata(&path)
                    .and_then(|m| m.modified())
                    .map(|t| SystemTime::now().duration_since(t).unwrap_or_default() > STALE_TMP)
                    .unwrap_or(false)
            } else {
                false
            };
            if remove && fs::remove_file(&path).is_ok() {
                n += 1;
            }
        }
        n
    }
}

// ───────────────────────────── Tổng quan Nhật ký ─────────────────────────────

#[derive(Debug, Serialize)]
pub struct JournalEntry {
    pub summary: ReadingSummary,
    /// `None` = chưa có ghim / thẻ / ghi chú.
    pub meta: Option<ReadingMeta>,
}

#[derive(Debug, Serialize)]
pub struct Overview {
    /// Số lượt trả về (đã áp dụng `query`).
    pub entries: Vec<JournalEntry>,
    /// Số lượt trong toàn Nhật ký (không áp dụng `query`), tối đa `OVERVIEW_MAX`.
    pub total: usize,
    /// `true` nếu Nhật ký có hơn `OVERVIEW_MAX` lượt và danh sách bị cắt (cũ nhất bị bỏ).
    pub truncated: bool,
    /// `true` nếu chỉ mục FTS không dùng được: chỉ khớp trên câu hỏi/tổng hợp/tên lá/ghi chú/thẻ.
    pub search_degraded: bool,
    pub max: usize,
}

/// Danh sách TOÀN BỘ lượt (không cắt ở 1.000 như `list_readings`) + meta, có thể tìm.
///
/// Tìm = hợp của (a) FTS không dấu của Nhật ký (như `search_readings`) và (b) khớp mọi từ trong
/// tổng hợp câu hỏi/tên lá/ghi chú/thẻ (chuỗi con, không dấu) — để ghi chú và thẻ tìm được mà
/// không phải đưa ghi chú vào chỉ mục FTS.
pub fn overview(j: &Journal, query: &str) -> Overview {
    let mut all = j.list(OVERVIEW_MAX + 1);
    let truncated = all.len() > OVERVIEW_MAX;
    all.truncate(OVERVIEW_MAX);
    let total = all.len();
    let metas = j.meta().list_unlocked_locked();

    let tokens: Vec<String> = fold(query).0.split_whitespace().filter(|t| t.chars().any(char::is_alphanumeric)).map(str::to_owned).collect();
    let mut degraded = false;
    let fts: HashSet<_> = if tokens.is_empty() {
        HashSet::new()
    } else {
        match j.search(query, OVERVIEW_MAX) {
            Ok(v) => v.into_iter().map(|s| s.id).collect(),
            Err(JournalError::Unavailable | JournalError::Index(_)) => {
                degraded = true;
                HashSet::new()
            }
        }
    };

    let entries = all
        .into_iter()
        .filter_map(|s| {
            let meta = metas.get(&s.id).cloned();
            if !tokens.is_empty() && !fts.contains(&s.id) {
                let hay = {
                    let cards = s.cards.iter().map(|(n, _)| n.as_str()).collect::<Vec<_>>().join(" ");
                    let m = meta.as_ref().map(ReadingMeta::folded_text).unwrap_or_default();
                    format!("{} {} {}", fold(&s.question).0, fold(&format!("{} {cards}", s.summary)).0, m)
                };
                if !tokens.iter().all(|t| hay.contains(t.as_str())) {
                    return None;
                }
            }
            Some(JournalEntry { summary: s, meta })
        })
        .collect();
    Overview { entries, total, truncated, search_degraded: degraded, max: OVERVIEW_MAX }
}

impl MetaStore {
    fn list_unlocked_locked(&self) -> HashMap<Uuid, ReadingMeta> {
        let _g = self.lock();
        self.list_unlocked()
    }
}

// ───────────────────────────── Lệnh Tauri ─────────────────────────────

#[tauri::command(rename_all = "snake_case")]
pub async fn journal_overview(state: State<'_, AppState>, query: Option<String>) -> CmdResult<Overview> {
    let j = state.journal.clone();
    run_blocking(move || overview(&j, query.as_deref().unwrap_or(""))).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn get_reading_meta(state: State<'_, AppState>, reading_id: Uuid) -> CmdResult<ReadingMeta> {
    let j = state.journal.clone();
    run_blocking(move || j.get_meta(reading_id)).await
}

/// Không tạo meta cho lượt không tồn tại (`not_found`). Patch sai → `invalid`, không đổi gì.
#[tauri::command(rename_all = "snake_case")]
pub async fn set_reading_meta(state: State<'_, AppState>, reading_id: Uuid, patch: MetaPatch) -> CmdResult<ReadingMeta> {
    let j = state.journal.clone();
    Ok(run_blocking(move || j.set_meta(reading_id, patch)).await??)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::reading::{Draw, Reading, ReadingStatus};
    use crate::storage::tests::tmp_storage;

    fn reading(q: &str) -> Reading {
        let t = Utc::now();
        Reading {
            id: Uuid::new_v4(),
            question: q.into(),
            status: ReadingStatus::Done,
            created_at: t,
            updated_at: t,
            spread_id: "one".into(),
            draws: vec![Draw {
                position: 0,
                position_label_vi: "Thông điệp".into(),
                fan_index: 3,
                card_id: "major-17".into(),
                name_vi: "Ngôi Sao".into(),
                name_en: "The Star".into(),
                reversed: true,
                art_key: "m17".into(),
            }],
            ..Reading::default()
        }
    }

    fn patch(pinned: Option<bool>, tags: &[&str], notes: Option<&str>) -> MetaPatch {
        MetaPatch { pinned, tags: if tags.is_empty() { None } else { Some(tags.iter().map(|s| s.to_string()).collect()) }, notes: notes.map(str::to_owned) }
    }

    #[test]
    fn tags_are_normalised_and_limited() {
        let t = clean_tags(&["  #Tình  yêu ".into(), "tinh yeu".into(), "".into(), "#".into(), "Công\nviệc".into()]).unwrap();
        assert_eq!(t, vec!["Tình yêu", "Công việc"]);
        assert!(clean_tags(&["x".repeat(MAX_TAG_CHARS + 1)]).is_err());
        assert!(clean_tags(&["ê".repeat(MAX_TAG_CHARS)]).is_ok(), "đếm theo ký tự, không theo byte");
        let nine: Vec<String> = (0..=MAX_TAGS).map(|i| format!("t{i}")).collect();
        assert!(clean_tags(&nine).is_err());
        assert_eq!(clean_notes("a\r\nb\u{7}\tc \n").unwrap(), "a\nb\tc");
        assert!(clean_notes(&"ố".repeat(MAX_NOTE_CHARS + 1)).is_err());
        assert!(clean_notes(&"ố".repeat(MAX_NOTE_CHARS)).is_ok());
    }

    #[test]
    fn roundtrip_private_and_empty_removes_file() {
        let s = tmp_storage();
        let j = Journal::open(s.clone());
        let r = reading("Công việc?");
        j.save(&r).unwrap();
        let m = j.set_meta(r.id, patch(Some(true), &["Việc"], Some("Nhớ xem lại"))).unwrap();
        assert!(m.pinned && m.updated_at.is_some());
        assert_eq!(j.get_meta(r.id).notes, "Nhớ xem lại");
        let file = s.root().join(META_DIR).join(format!("{}.json", r.id));
        assert!(file.exists());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&file).unwrap().permissions().mode() & 0o777, 0o600);
            assert_eq!(fs::metadata(file.parent().unwrap()).unwrap().permissions().mode() & 0o777, 0o700);
        }
        // Ghi chú không lọt vào file lượt đọc hay chỉ mục FTS.
        assert!(!fs::read_to_string(s.reading_path(r.id)).unwrap().contains("Nhớ xem lại"));
        assert!(j.search("nho xem lai", 10).unwrap().is_empty());
        // Patch sai không đổi gì; patch từng phần giữ phần khác.
        assert!(j.set_meta(r.id, patch(None, &[], Some(&"x".repeat(MAX_NOTE_CHARS + 1)))).is_err());
        j.set_meta(r.id, patch(Some(false), &[], None)).unwrap();
        let m = j.get_meta(r.id);
        assert_eq!((m.pinned, m.tags, m.notes.as_str()), (false, vec!["Việc".to_string()], "Nhớ xem lại"));
        // Xoá hết → file biến mất.
        j.set_meta(r.id, MetaPatch { pinned: None, tags: Some(vec![]), notes: Some("  ".into()) }).unwrap();
        assert!(!file.exists());
        fs::remove_dir_all(s.root()).ok();
    }

    #[test]
    fn delete_reading_removes_meta_and_blocks_recreation() {
        let s = tmp_storage();
        let j = Journal::open(s.clone());
        let r = reading("q");
        j.save(&r).unwrap();
        j.set_meta(r.id, patch(Some(true), &["a"], Some("bí mật"))).unwrap();
        let file = s.root().join(META_DIR).join(format!("{}.json", r.id));
        assert!(j.delete(r.id).unwrap());
        assert!(!file.exists());
        assert!(j.get_meta(r.id).is_empty());
        assert!(matches!(j.set_meta(r.id, patch(Some(true), &[], None)), Err(MetaError::NotFound(_))));
        assert!(!file.exists(), "không tạo meta mồ côi cho lượt đã xoá");
        // Xoá lượt chỉ có meta mồ côi (JSON đã mất trước): vẫn dọn.
        let ghost = Uuid::new_v4();
        let store = j.meta();
        store.put_unlocked(ghost, &ReadingMeta { pinned: true, ..Default::default() }).unwrap();
        assert!(!j.delete(ghost).unwrap());
        assert!(!store.list_unlocked().contains_key(&ghost));
        fs::remove_dir_all(s.root()).ok();
    }

    #[test]
    fn sync_prunes_orphans_and_stale_tmp_but_keeps_live_meta() {
        let s = tmp_storage();
        let j = Journal::open(s.clone());
        let live = reading("sống");
        j.save(&live).unwrap();
        j.set_meta(live.id, patch(Some(true), &[], None)).unwrap();
        let dir = s.root().join(META_DIR);
        let orphan = dir.join(format!("{}.json", Uuid::new_v4()));
        fs::write(&orphan, br#"{"pinned":true}"#).unwrap();
        let fresh_tmp = dir.join(format!("{}.tmp-abc", Uuid::new_v4()));
        fs::write(&fresh_tmp, b"{").unwrap();
        let unrelated = dir.join("readme.txt");
        fs::write(&unrelated, b"x").unwrap();
        j.sync();
        assert!(!orphan.exists());
        assert!(fresh_tmp.exists(), "tmp mới có thể đang được ghi → giữ lại");
        assert!(unrelated.exists());
        assert!(j.get_meta(live.id).pinned);
        fs::remove_dir_all(s.root()).ok();
    }

    #[test]
    fn corrupt_meta_is_not_overwritten_when_pinning() {
        let s = tmp_storage();
        let j = Journal::open(s.clone());
        let r = reading("q");
        j.save(&r).unwrap();
        let dir = s.root().join(META_DIR);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join(format!("{}.json", r.id)), b"{truncated").unwrap();
        assert!(j.get_meta(r.id).is_empty());
        assert!(j.set_meta(r.id, patch(Some(true), &[], None)).is_err());
        assert_eq!(fs::read(dir.join(format!("{}.json", r.id))).unwrap(), b"{truncated");
        fs::remove_dir_all(s.root()).ok();
    }

    #[test]
    fn overview_returns_everything_and_searches_notes_tags_and_index() {
        let s = tmp_storage();
        let j = Journal::open(s.clone());
        let a = reading("Tình cảm năm nay?");
        let b = reading("Công việc mới");
        let c = reading("Sức khoẻ");
        for r in [&a, &b, &c] {
            j.save(r).unwrap();
        }
        j.set_meta(b.id, patch(None, &["Gia đình"], Some("Hỏi lại sau tháng Ba"))).unwrap();
        let all = overview(&j, "");
        assert_eq!((all.entries.len(), all.total, all.truncated, all.search_degraded), (3, 3, false, false));
        assert!(all.entries.iter().find(|e| e.summary.id == a.id).unwrap().meta.is_none());
        // Ghi chú, thẻ (không dấu, nhiều từ) → tìm được; FTS thường vẫn hoạt động.
        assert_eq!(overview(&j, "thang ba").entries.iter().map(|e| e.summary.id).collect::<Vec<_>>(), vec![b.id]);
        assert_eq!(overview(&j, "gia dinh").entries.len(), 1);
        assert_eq!(overview(&j, "tinh cam").entries[0].summary.id, a.id);
        assert_eq!(overview(&j, "ngoi sao").entries.len(), 3);
        assert!(overview(&j, "tinh cam thang ba").entries.is_empty(), "AND giữa từ của 2 lượt khác nhau");
        assert!(overview(&j, "\" OR *").entries.len() <= 3);
        // Xoá → hết trong tổng quan và tìm kiếm.
        j.delete(b.id).unwrap();
        assert_eq!(overview(&j, "thang ba").entries.len(), 0);
        assert_eq!(overview(&j, "").total, 2);
        fs::remove_dir_all(s.root()).ok();
    }
}
