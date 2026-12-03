import { describe, expect, it } from "vitest";
import { getFileExtension, isAudioFile, isExcalidrawFile, isUnsupportedFileTab, isVideoFile } from "./fileTypes";

describe("fileTypes", () => {
  describe("getFileExtension", () => {
    it("extracts extension from a simple filename", () => {
      expect(getFileExtension("main.ts")).toBe("ts");
    });

    it("extracts extension from a path with forward slashes", () => {
      expect(getFileExtension("src/renderer/components/FileEditor.tsx")).toBe("tsx");
    });

    it("extracts extension from a Windows-style path with backslashes", () => {
      expect(getFileExtension("C:\\Users\\dev\\project\\main.rs")).toBe("rs");
    });

    it("extracts extension from a mixed separator path", () => {
      expect(getFileExtension("C:\\Users\\dev/project/file.go")).toBe("go");
    });

    it("returns empty string for files without extension", () => {
      expect(getFileExtension("Makefile")).toBe("");
    });

    it("returns empty string for dotfiles", () => {
      expect(getFileExtension(".gitignore")).toBe("");
    });

    it("handles dotfiles in Windows paths", () => {
      expect(getFileExtension("C:\\Users\\dev\\.env")).toBe("");
    });

    it("handles multiple dots correctly", () => {
      expect(getFileExtension("archive.test.ts")).toBe("ts");
    });

    it("normalizes to lowercase", () => {
      expect(getFileExtension("README.MD")).toBe("md");
    });

    it("returns empty string for empty path", () => {
      expect(getFileExtension("")).toBe("");
    });

    it("handles dots in directory names (Windows path)", () => {
      expect(getFileExtension("C:\\my.project\\src\\main.py")).toBe("py");
    });

    it("handles dots in directory names (Unix path)", () => {
      expect(getFileExtension("/home/user/my.project/src/main.py")).toBe("py");
    });
  });

  describe("isVideoFile", () => {
    it("returns true for common video extensions", () => {
      expect(isVideoFile("video.mp4")).toBe(true);
      expect(isVideoFile("clip.mov")).toBe(true);
      expect(isVideoFile("movie.mkv")).toBe(true);
      expect(isVideoFile("stream.webm")).toBe(true);
      expect(isVideoFile("recording.avi")).toBe(true);
    });

    it("returns true for Windows-style video paths", () => {
      expect(isVideoFile("C:\\Users\\videos\\demo.mp4")).toBe(true);
    });

    it("returns false for non-video files", () => {
      expect(isVideoFile("image.png")).toBe(false);
      expect(isVideoFile("song.mp3")).toBe(false);
      expect(isVideoFile("readme.md")).toBe(false);
    });

    it("returns false for files without extension", () => {
      expect(isVideoFile("video")).toBe(false);
    });

    it("is case-insensitive", () => {
      expect(isVideoFile("VIDEO.MP4")).toBe(true);
    });
  });

  describe("isAudioFile", () => {
    it("returns true for common audio extensions", () => {
      expect(isAudioFile("song.mp3")).toBe(true);
      expect(isAudioFile("audio.wav")).toBe(true);
      expect(isAudioFile("track.flac")).toBe(true);
      expect(isAudioFile("podcast.aac")).toBe(true);
      expect(isAudioFile("sound.ogg")).toBe(true);
    });

    it("returns true for Windows-style audio paths", () => {
      expect(isAudioFile("C:\\Users\\music\\song.mp3")).toBe(true);
    });

    it("returns false for non-audio files", () => {
      expect(isAudioFile("video.mp4")).toBe(false);
      expect(isAudioFile("image.png")).toBe(false);
      expect(isAudioFile("readme.md")).toBe(false);
    });

    it("returns false for files without extension", () => {
      expect(isAudioFile("music")).toBe(false);
    });

    it("is case-insensitive", () => {
      expect(isAudioFile("SONG.MP3")).toBe(true);
    });
  });

  describe("isExcalidrawFile", () => {
    it("returns true for .excalidraw files", () => {
      expect(isExcalidrawFile("a.excalidraw")).toBe(true);
    });

    it("returns true for .excalidraw files in subdirectories", () => {
      expect(isExcalidrawFile("dir/b.excalidraw")).toBe(true);
    });

    it("is case-insensitive", () => {
      expect(isExcalidrawFile("A.EXCALIDRAW")).toBe(true);
    });

    it("returns false for non-excalidraw files", () => {
      expect(isExcalidrawFile("note.txt")).toBe(false);
    });

    it("returns false for files without extension", () => {
      expect(isExcalidrawFile("noext")).toBe(false);
    });

    it("returns false when excalidraw is not the final extension", () => {
      expect(isExcalidrawFile("a.excalidraw.svg")).toBe(false);
    });

    it("returns false for empty string", () => {
      expect(isExcalidrawFile("")).toBe(false);
    });
  });

  describe("media extensions are not unsupported", () => {
    it("video extensions are not treated as unsupported", () => {
      expect(isUnsupportedFileTab("video.mp4")).toBe(false);
      expect(isUnsupportedFileTab("clip.mov")).toBe(false);
      expect(isUnsupportedFileTab("movie.mkv")).toBe(false);
      expect(isUnsupportedFileTab("stream.webm")).toBe(false);
    });

    it("audio extensions are not treated as unsupported", () => {
      expect(isUnsupportedFileTab("song.mp3")).toBe(false);
      expect(isUnsupportedFileTab("audio.wav")).toBe(false);
      expect(isUnsupportedFileTab("track.flac")).toBe(false);
      expect(isUnsupportedFileTab("sound.ogg")).toBe(false);
    });
  });
});
