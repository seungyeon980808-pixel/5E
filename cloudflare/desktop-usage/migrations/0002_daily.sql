-- 날짜별 이용 추이와 재방문 비율용. 웹 집계(daily_visitors)와 같은 모양이다.
CREATE TABLE IF NOT EXISTS daily_installations (
  day TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  PRIMARY KEY (day, fingerprint)
) WITHOUT ROWID;
