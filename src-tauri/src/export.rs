//! Xuất 1 lượt đọc ra Markdown (plan v4 §4). Chỉ lượt đã `done`; lượt `support` không bao giờ xuất được.
//! Disclaimer "chỉ mang tính giải trí" luôn có trong file.

use chrono::Local;

use crate::reading::{Reading, ReadingKind, ReadingStatus};
use crate::safety;
use crate::spreads::Spread;

#[derive(Debug, PartialEq, Eq, thiserror::Error)]
pub enum ExportError {
    #[error("Lượt đọc này đã tạm dừng vì lý do an toàn nên không xuất được")]
    Support,
    #[error("Chỉ xuất được lượt đã luận giải xong")]
    NotDone,
}

/// Tên file gợi ý: `tarot-YYYY-MM-DD-<8 ký tự id>.md`.
pub fn file_name(r: &Reading) -> String {
    let id = r.id.simple().to_string();
    format!("tarot-{}-{}.md", r.created_at.with_timezone(&Local).format("%Y-%m-%d"), &id[..8])
}

/// Một dòng Markdown an toàn: gộp xuống dòng (giữ cấu trúc danh sách/tiêu đề).
fn line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn markdown(r: &Reading, spread: &Spread) -> Result<String, ExportError> {
    match r.status {
        ReadingStatus::Support => return Err(ExportError::Support),
        ReadingStatus::Done => {}
        _ => return Err(ExportError::NotDone),
    }
    let daily = r.kind == ReadingKind::Daily;
    let name_of = |id: &str| r.cast.iter().find(|c| c.id == id).map_or(id.to_owned(), |c| c.name.clone());
    let mut md = String::new();
    let mut push = |s: &str| {
        md.push_str(s);
        md.push('\n');
    };

    push(if daily { "# Lá của ngày" } else { "# Lượt đọc tarot" });
    push("");
    push(&format!("> {}", line(&r.question)));
    push("");
    push(&format!("- Kiểu trải: {}", spread.name_vi));
    push(&format!("- Thời gian: {}", r.created_at.with_timezone(&Local).format("%H:%M %d/%m/%Y")));
    push("");

    push("## Các lá");
    push("");
    for d in &r.draws {
        let o = if d.reversed { "ngược" } else { "xuôi" };
        push(&format!("{}. **{}** — {} ({}), {o}", d.position + 1, line(&d.position_label_vi), d.name_vi, d.name_en));
    }
    push("");

    push(if daily { "## Lời thầy bói" } else { "## Lời các thầy bói" });
    for o in &r.outputs {
        push("");
        push(&format!("### {}", name_of(&o.reader_id)));
        push("");
        match &o.output {
            Some(out) => {
                for p in &out.positions {
                    let label = r.draws.iter().find(|d| d.position == p.position).map_or(String::new(), |d| line(&d.position_label_vi));
                    push(&format!("- **{label}:** {}", line(&p.interpretation)));
                }
                push("");
                push(&line(&out.overall));
            }
            None => push(&format!("_Không luận giải được: {}_", line(o.failed.as_deref().unwrap_or("không rõ lý do")))),
        }
    }
    push("");

    let disclaimer = match &r.synthesis {
        Some(s) => {
            if !daily {
                push(&format!("## Lời Trưởng Thầy ({})", name_of(&r.chief_reader_id)));
                push("");
                push(&line(&s.summary));
                for (title, items) in [("Hội đồng đồng thuận", &s.agreements), ("Các cách hiểu khác nhau", &s.divergences), ("Lời khuyên", &s.advice)] {
                    if !items.is_empty() {
                        push("");
                        push(&format!("**{title}**"));
                        push("");
                        for x in items {
                            push(&format!("- {}", line(x)));
                        }
                    }
                }
                push("");
            }
            s.disclaimer.clone()
        }
        None => String::new(),
    };

    if !r.followups.is_empty() {
        push("## Hỏi tiếp");
        for f in &r.followups {
            push("");
            push(&format!("**Hỏi:** {}", line(&f.question)));
            push("");
            push(&format!("**Đáp:** {}", line(&f.answer)));
        }
        push("");
    }

    push("---");
    push("");
    // Luôn có câu bắt buộc, kể cả khi disclaimer của mô hình trống.
    let required = safety::disclaimer(&r.safety_flags);
    let d = if disclaimer.contains(&required) { disclaimer } else { format!("{} {required}", disclaimer.trim()).trim().to_owned() };
    push(&format!("_{}_", line(&d)));
    push("");
    push(&format!("_Xuất từ TarotCouncil {}._", env!("CARGO_PKG_VERSION")));
    Ok(md)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::reading::{FollowUp, ReaderResult};
    use crate::safety::Category;
    use crate::spreads;
    use crate::table::{self, Created};
    use crate::validate::{PositionReading, ReaderOutput, Synthesis, Tone};

    fn done() -> Reading {
        let cfg = crate::config::AppConfig::default();
        let Created::Reading(r) = table::create(&cfg, "Công việc sắp tới?", "three", &[crate::roster::CLASSIC_READER.into()], [1; 32]).unwrap() else {
            panic!()
        };
        let mut r = *r;
        table::auto_draw(&mut r).unwrap();
        r.outputs = vec![ReaderResult {
            reader_id: crate::roster::CLASSIC_READER.into(),
            output: Some(ReaderOutput {
                positions: r.draws.iter().map(|d| PositionReading { position: d.position, card_id: d.card_id.clone(), interpretation: "Kiên nhẫn\nnhé.".into() }).collect(),
                overall: "Mọi thứ ổn.".into(),
                tone: Tone::Hopeful,
                crisis: false,
            }),
            failed: None,
            warnings: vec![],
        }];
        r.synthesis = Some(Synthesis { summary: "Tổng hợp.".into(), advice: vec!["Nghỉ ngơi".into()], disclaimer: "Vui thôi.".into(), ..Synthesis::default() });
        r.status = ReadingStatus::Done;
        r
    }

    #[test]
    fn exports_cards_readers_synthesis_and_disclaimer() {
        let r = done();
        let md = markdown(&r, spreads::get("three").unwrap()).unwrap();
        assert!(md.starts_with("# Lượt đọc tarot\n\n> Công việc sắp tới?"));
        for d in &r.draws {
            assert!(md.contains(&d.name_vi), "{md}");
        }
        assert!(md.contains("Kiên nhẫn nhé."), "xuống dòng được gộp");
        assert!(md.contains("## Lời Trưởng Thầy") && md.contains("- Nghỉ ngơi"));
        assert!(md.contains("Vui thôi.") && md.contains("chỉ mang tính giải trí"));
    }

    #[test]
    fn required_disclaimer_present_even_if_model_gave_none() {
        let mut r = done();
        r.safety_flags = vec![Category::Medical];
        r.synthesis.as_mut().unwrap().disclaimer = String::new();
        let md = markdown(&r, spreads::get("three").unwrap()).unwrap();
        assert!(md.contains("chỉ mang tính giải trí") && md.contains("không phải lời khuyên y tế"));
    }

    #[test]
    fn support_and_unfinished_readings_are_refused() {
        let mut r = done();
        r.status = ReadingStatus::Support;
        assert_eq!(markdown(&r, spreads::get("three").unwrap()), Err(ExportError::Support));
        r.status = ReadingStatus::Interpreting;
        assert_eq!(markdown(&r, spreads::get("three").unwrap()), Err(ExportError::NotDone));
    }

    #[test]
    fn daily_has_no_chief_section_and_followups_are_included() {
        let mut r = done();
        r.kind = ReadingKind::Daily;
        r.followups = vec![FollowUp { question: "Còn gì?".into(), answer: "Bình tĩnh.".into(), disclaimer: String::new(), warnings: vec![], created_at: chrono::Utc::now() }];
        let md = markdown(&r, spreads::get("three").unwrap()).unwrap();
        assert!(md.starts_with("# Lá của ngày"));
        assert!(!md.contains("Lời Trưởng Thầy"));
        assert!(md.contains("**Hỏi:** Còn gì?") && md.contains("**Đáp:** Bình tĩnh."));
    }

    #[test]
    fn file_name_is_dated_and_short() {
        let n = file_name(&done());
        assert!(n.starts_with("tarot-") && n.ends_with(".md") && n.len() == "tarot-2026-12-13-12345678.md".len(), "{n}");
    }

    #[test]
    fn custom_spread_exports_from_snapshot_name() {
        let cfg = crate::config::AppConfig::default();
        let Created::Reading(r) =
            table::create(&cfg, "Công việc sắp tới?", &spreads::fixtures::sample(), &[crate::roster::CLASSIC_READER.into()], [1; 32]).unwrap()
        else {
            panic!()
        };
        let mut r = *r;
        table::auto_draw(&mut r).unwrap();
        r.synthesis = Some(Synthesis { summary: "Tổng hợp.".into(), ..Synthesis::default() });
        r.status = ReadingStatus::Done;
        let spread = spreads::for_reading(&r).expect("snapshot hợp lệ");
        let md = markdown(&r, &spread).unwrap();
        assert!(md.contains("- Kiểu trải: Ba bước nhỏ"), "{md}");
        assert!(spreads::get(&r.spread_id).is_none(), "id đã chụp không nằm trong danh sách dựng sẵn");
    }
}
