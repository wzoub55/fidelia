alter table fidelia.users
  add column password_hash text,
  add column session_version integer not null default 0;
