-- あたまの朝ごはん：記録のテーブル
-- user_id：LINEの利用者番号を秘密の値で変換したもの（元の番号には戻せない）
-- day：いただいた日（YYYY-MM-DD）
-- body：体操をしたか（1 / 0）
CREATE TABLE IF NOT EXISTS stamps (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  body INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
