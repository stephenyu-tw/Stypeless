create table if not exists rate_limits (
  viewer_sub text not null,
  bucket text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (viewer_sub, bucket)
);
