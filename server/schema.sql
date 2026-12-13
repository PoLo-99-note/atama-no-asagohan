-- あたまの朝ごはん：記録のテーブル（保存するのは最小限）
-- user_id：LINEの利用者番号を秘密の値で変換したもの（元の番号には戻せない）
-- day：いただいた日（YYYY-MM-DD）
CREATE TABLE IF NOT EXISTS stamps (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
);

-- 毎朝の通知の結果（日付と結果のコードだけ。だれに送ったかは残さない）
CREATE TABLE IF NOT EXISTS sends (
  day TEXT PRIMARY KEY,
  status TEXT NOT NULL
);
