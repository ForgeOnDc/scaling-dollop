CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  username_l TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  is_owner INTEGER NOT NULL DEFAULT 0,
  pfp_url TEXT,
  theme_color TEXT DEFAULT '#7c5cff',
  banned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  section TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  position INTEGER NOT NULL
);

CREATE TABLE threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  body TEXT NOT NULL,
  images TEXT NOT NULL DEFAULT '[]',
  videos TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);

INSERT INTO categories (section, slug, name, description, position) VALUES
('board','announcements','Announcements','Official announcements from staff.',1),
('board','rules','Rules','Forum rules — read before posting.',2),
('board','updates','Updates','Site and school updates.',3),
('general','general-discussion','General Discussion','Talk about anything.',1),
('general','other','Other','Everything else.',2),
('tips','homework','Homework','Homework help and questions.',1),
('tips','revision-tips','Revision Tips','Share revision techniques.',2),
('tips','help','Help','Ask for help here.',3),
('tips','unrelated','Unrelated','Off-topic chat.',4);

CREATE TABLE IF NOT EXISTS media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
