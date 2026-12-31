// Subtitle files: reading .srt and .vtt, writing WebVTT, and finding the line at a time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cueAt, parseSubtitles, subtitleProblem, toVtt } from "../src/lib/subtitles.ts";
import { codeForLanguage } from "../src/lib/subtitle-languages.ts";

const SRT = "\uFEFF1\r\n00:00:01,000 --> 00:00:03,500\r\n<i>Hello</i> there\r\nsecond line\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,000\r\nBye\r\n";
const VTT = "WEBVTT\n\nNOTE a note\n\n00:01.000 --> 00:02.000 align:start\nShort stamp\n\nid-2\n01:00:00.250 --> 01:00:01.000\nAn hour in\n";

test("reads srt with a BOM, CRLF, tags and two lines", () => {
  assert.deepEqual(parseSubtitles(SRT), [
    { start: 1, end: 3.5, text: "Hello there\nsecond line" },
    { start: 4, end: 5, text: "Bye" },
  ]);
});

test("reads vtt with notes, settings, short stamps and cue ids", () => {
  assert.deepEqual(parseSubtitles(VTT), [
    { start: 1, end: 2, text: "Short stamp" },
    { start: 3600.25, end: 3601, text: "An hour in" },
  ]);
});

test("skips lines whose times are missing or backwards", () => {
  assert.deepEqual(parseSubtitles("1\n00:00:05,000 --> 00:00:04,000\nBackwards\n\n2\nno times\nhere"), []);
});

test("writes vtt that reads back the same, and can't be broken by its text", () => {
  const cues = [{ start: 61.5, end: 62, text: "a --> b" }, { start: 3725.001, end: 3726, text: "x\ny" }];
  const vtt = toVtt(cues);
  assert.match(vtt, /^WEBVTT\n\n00:01:01.500 --> 00:01:02.000\na -> b\n\n01:02:05.001 --> 01:02:06.000\nx\ny\n$/);
  assert.deepEqual(parseSubtitles(vtt), [{ start: 61.5, end: 62, text: "a -> b" }, { start: 3725.001, end: 3726, text: "x\ny" }]);
});

test("finds the line showing at a time", () => {
  const cues = parseSubtitles(SRT);
  assert.equal(cueAt(cues, 0.5), null);
  assert.equal(cueAt(cues, 2)?.text, "Hello there\nsecond line");
  assert.equal(cueAt(cues, 3.7), null);
  assert.equal(cueAt(cues, 4.2)?.text, "Bye");
});

test("explains a file that can't be used", () => {
  assert.equal(subtitleProblem(SRT), null);
  assert.match(subtitleProblem("just words") ?? "", /no subtitle lines/);
  assert.match(subtitleProblem("x".repeat(1_000_001)) ?? "", /over 1 MB/);
});

test("language codes Google uses, from the names the site shows", () => {
  assert.equal(codeForLanguage("Welsh"), "cy");
  assert.equal(codeForLanguage("Portuguese"), "pt");
  assert.equal(codeForLanguage("German"), "de");
  assert.equal(codeForLanguage("Klingon"), "kl");
});
