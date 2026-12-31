-- Real subtitle files. A creator uploads an .srt or .vtt; it is kept here as WebVTT. A track
-- Google Translate made from another one names that track in translated_from, and is made
-- once per language: the first viewer to ask pays for it, everyone after reads it.
alter table video_subtitle_tracks add column if not exists vtt text;
alter table video_subtitle_tracks add column if not exists translated_from uuid references video_subtitle_tracks(id) on delete cascade;
create unique index if not exists video_subtitle_tracks_translation_idx
  on video_subtitle_tracks (translated_from, language_code) where translated_from is not null;
