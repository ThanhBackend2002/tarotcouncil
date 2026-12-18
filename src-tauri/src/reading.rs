//! Bản ghi 1 lượt đọc (plan §4 — Lưu trữ): `{app_data}/tarotcouncil/readings/{id}.json`.
//! JSON là nguồn sự thật; FTS chỉ là dữ liệu phụ (xem `journal.rs`).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::models::{CallUsage, TokenUsage};
use crate::spreads::SpreadSnapshot;
use crate::validate::{ReaderOutput, Synthesis};

/// v2: thêm `kind` (lá của ngày) và `followups` (hỏi tiếp). File v1 vẫn đọc được — trường thiếu nhận mặc định.
pub const READING_SCHEMA_VERSION: u32 = 2;

/// Lượt đọc có `spread_snapshot` (trải riêng, M15) ghi `schema_version` 3. Chỉ thêm trường tuỳ chọn:
/// KHÔNG migration, file v1/v2 đọc nguyên trạng và không bị ghi lại chỉ vì được xem.
pub const CUSTOM_SPREAD_SCHEMA_VERSION: u32 = 3;

/// Số câu hỏi tiếp tối đa cho 1 lượt đọc (plan v4 §5).
pub const MAX_FOLLOWUPS: usize = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum ReadingKind {
    #[default]
    Normal,
    /// Lá của ngày: trải 1 lá, 1 thầy bói, không có pha Trưởng thầy; tối đa 1 lượt mỗi ngày (giờ máy).
    Daily,
}

/// 1 câu hỏi tiếp và lời đáp của Trưởng thầy (chỉ lưu khi đã qua cổng an toàn + hậu kiểm).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FollowUp {
    pub question: String,
    pub answer: String,
    pub disclaimer: String,
    #[serde(default)]
    pub warnings: Vec<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum ReadingStatus {
    #[default]
    Drawing,
    Drawn,
    Interpreting,
    Done,
    Failed,
    Cancelled,
    Support,
}

impl ReadingStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Drawing => "drawing",
            Self::Drawn => "drawn",
            Self::Interpreting => "interpreting",
            Self::Done => "done",
            Self::Failed => "failed",
            Self::Cancelled => "cancelled",
            Self::Support => "support",
        }
    }
}

/// Snapshot đầy đủ của 1 lá đã bốc (tên + nhãn vị trí) — đổi bản dịch ở bản sau không làm sai lượt cũ.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Draw {
    pub position: u8,
    pub position_label_vi: String,
    /// Chỉ số CỐ ĐỊNH trong `deck_order` (0–77).
    pub fan_index: u8,
    pub card_id: String,
    pub name_vi: String,
    pub name_en: String,
    pub reversed: bool,
    pub art_key: String,
}

/// Nhân vật tham gia (ảnh chụp lúc tạo lượt đọc → Nhật ký hiển thị đúng dù persona đã đổi).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CastMember {
    pub id: String,
    pub name: String,
    pub title: String,
    pub color: String,
    pub icon: String,
    pub model: String,
    pub level: crate::config::RoleLevel,
    pub appearance: crate::config::Appearance,
}

impl CastMember {
    pub fn of(r: &crate::config::RoleDef) -> Self {
        Self {
            id: r.id.clone(),
            name: r.name.clone(),
            title: r.title.clone(),
            color: r.color.clone(),
            icon: r.icon.clone(),
            model: r.model.clone(),
            level: r.level,
            appearance: r.appearance.clone(),
        }
    }
}

/// Kết quả của 1 thầy bói trong attempt hiện tại.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ReaderResult {
    pub reader_id: String,
    pub output: Option<ReaderOutput>,
    /// Lý do thất bại (UI hiện nghĩa gốc tĩnh thay thế).
    pub failed: Option<String>,
    /// Tín hiệu bổ trợ (vd nhắc tên lá ngoài lượt bốc) — không quyết định đạt/trượt.
    #[serde(default)]
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Reading {
    pub schema_version: u32,
    pub id: Uuid,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub app_version: String,
    pub deck_version: u32,

    pub kind: ReadingKind,
    pub question: String,
    /// Kiểu dựng sẵn ("three"…) hoặc `custom-<hash>` của trải riêng (khi đó `spread_snapshot` có mặt).
    pub spread_id: String,
    /// Bản chụp BẤT BIẾN của trải riêng, đã kiểm tra lúc tạo. Mở lại / xác minh / luận / xuất chỉ dùng bản này.
    pub spread_snapshot: Option<SpreadSnapshot>,
    pub reader_ids: Vec<String>,
    pub chief_reader_id: String,
    pub cast: Vec<CastMember>,
    /// Nhóm nhạy cảm của câu hỏi (y tế / tài chính / pháp lý) → disclaimer bắt buộc.
    pub safety_flags: Vec<crate::safety::Category>,

    // ── Tráo và bốc (KHÔNG gửi lên UI — xem `public_view`) ──
    pub seed_hex: String,
    pub shuffle_algo_version: u32,
    pub reversed_enabled: bool,
    pub deck_order: Vec<u8>,
    pub reversed_flags: Vec<bool>,
    pub picks: Vec<u8>,
    pub draws: Vec<Draw>,

    // ── Luận giải ──
    pub attempt_id: u32,
    pub outputs: Vec<ReaderResult>,
    pub synthesis: Option<Synthesis>,
    pub usage: TokenUsage,
    pub calls: Vec<CallUsage>,
    pub status: ReadingStatus,
    pub error: Option<String>,

    // ── Hỏi tiếp (sau khi `done`) ──
    pub followups: Vec<FollowUp>,
}

impl Default for Reading {
    fn default() -> Self {
        let now = Utc::now();
        Self {
            schema_version: READING_SCHEMA_VERSION,
            id: Uuid::nil(),
            created_at: now,
            updated_at: now,
            app_version: env!("CARGO_PKG_VERSION").into(),
            deck_version: 0,
            kind: ReadingKind::Normal,
            question: String::new(),
            spread_id: String::new(),
            spread_snapshot: None,
            reader_ids: vec![],
            chief_reader_id: String::new(),
            cast: vec![],
            safety_flags: vec![],
            seed_hex: String::new(),
            shuffle_algo_version: 0,
            reversed_enabled: true,
            deck_order: vec![],
            reversed_flags: vec![],
            picks: vec![],
            draws: vec![],
            attempt_id: 0,
            outputs: vec![],
            synthesis: None,
            usage: TokenUsage::default(),
            calls: vec![],
            status: ReadingStatus::Drawing,
            error: None,
            followups: vec![],
        }
    }
}

impl Reading {
    /// Bản gửi lên UI: lược bỏ `seed_hex`, `deck_order`, `reversed_flags` (plan §4).
    pub fn public_view(&self) -> serde_json::Value {
        let mut v = serde_json::to_value(self).unwrap_or_default();
        if let Some(o) = v.as_object_mut() {
            for k in ["seed_hex", "deck_order", "reversed_flags"] {
                o.remove(k);
            }
        }
        v
    }

    pub fn card_names(&self) -> String {
        self.draws.iter().map(|d| format!("{} {}", d.name_vi, d.name_en)).collect::<Vec<_>>().join(" · ")
    }

    pub fn summary_text(&self) -> String {
        self.synthesis.as_ref().map(|s| s.summary.clone()).unwrap_or_default()
    }

    /// Ai cần provider/model/key để luận giải: các thầy bói + Trưởng thầy (trừ lá của ngày).
    pub fn participants(&self) -> Vec<String> {
        let mut ids = self.reader_ids.clone();
        if self.kind != ReadingKind::Daily {
            ids.push(self.chief_reader_id.clone());
        }
        ids
    }

    /// Ai trả lời câu hỏi tiếp: Trưởng thầy; lá của ngày không có Trưởng thầy → thầy bói duy nhất.
    pub fn followup_responder(&self) -> &str {
        match self.kind {
            ReadingKind::Daily => self.reader_ids.first().map_or(self.chief_reader_id.as_str(), String::as_str),
            ReadingKind::Normal => &self.chief_reader_id,
        }
    }

    /// Văn bản đưa vào FTS: tổng hợp + các câu hỏi tiếp và lời đáp.
    pub fn search_text(&self) -> String {
        let mut t = self.summary_text();
        for f in &self.followups {
            t.push('\n');
            t.push_str(&f.question);
            t.push('\n');
            t.push_str(&f.answer);
        }
        t
    }

    pub fn summary(&self) -> ReadingSummary {
        ReadingSummary {
            id: self.id,
            kind: self.kind,
            created_at: self.created_at,
            question: self.question.clone(),
            spread_id: self.spread_id.clone(),
            status: self.status,
            cards: self.draws.iter().map(|d| (d.name_vi.clone(), d.reversed)).collect(),
            summary: self.summary_text(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ReadingSummary {
    pub id: Uuid,
    /// `serde(default)`: summary_json cũ trong FTS (trước v2) không có trường này.
    #[serde(default)]
    pub kind: ReadingKind,
    pub created_at: DateTime<Utc>,
    pub question: String,
    pub spread_id: String,
    pub status: ReadingStatus,
    /// (tên lá, ngược?)
    pub cards: Vec<(String, bool)>,
    pub summary: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn public_view_hides_shuffle_secrets() {
        let r = Reading { seed_hex: "ab".repeat(32), deck_order: vec![1, 2], reversed_flags: vec![true], ..Reading::default() };
        let v = r.public_view();
        for k in ["seed_hex", "deck_order", "reversed_flags"] {
            assert!(v.get(k).is_none(), "{k}");
        }
        assert_eq!(v["status"], "drawing");
    }

    #[test]
    fn tolerant_loader_fills_defaults() {
        let r: Reading = serde_json::from_str(r#"{"id":"00000000-0000-0000-0000-000000000001","question":"q","status":"done","future_field":1}"#).unwrap();
        assert_eq!(r.status, ReadingStatus::Done);
        assert!(r.draws.is_empty() && r.synthesis.is_none());
        assert_eq!(r.kind, ReadingKind::Normal);
        assert!(r.followups.is_empty());
        assert!(r.spread_snapshot.is_none(), "file cũ không có snapshot");
    }

    #[test]
    fn public_view_keeps_spread_snapshot_for_the_ui() {
        let snap = crate::spreads::parse_definition(&crate::spreads::fixtures::sample()).unwrap().snapshot;
        let r = Reading { spread_id: snap.id(), spread_snapshot: Some(snap), ..Reading::default() };
        let v = r.public_view();
        assert_eq!(v["spread_snapshot"]["positions"].as_array().map(Vec::len), Some(3));
        assert_eq!(v["spread_snapshot"]["version"], 1);
    }

    #[test]
    fn summary_json_v1_without_kind_still_parses() {
        let s: ReadingSummary = serde_json::from_str(
            r#"{"id":"00000000-0000-0000-0000-000000000001","created_at":"2026-11-17T00:00:00Z","question":"q","spread_id":"three","status":"done","cards":[],"summary":"s"}"#,
        )
        .unwrap();
        assert_eq!(s.kind, ReadingKind::Normal);
    }

    #[test]
    fn search_text_includes_followups() {
        let r = Reading {
            followups: vec![FollowUp {
                question: "Còn chuyện nhà?".into(),
                answer: "Hãy lắng nghe.".into(),
                disclaimer: String::new(),
                warnings: vec![],
                created_at: Utc::now(),
            }],
            ..Reading::default()
        };
        let t = r.search_text();
        assert!(t.contains("Còn chuyện nhà?") && t.contains("Hãy lắng nghe."));
    }
}
