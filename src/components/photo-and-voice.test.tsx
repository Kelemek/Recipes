/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { PhotoViewer } from "@/components/photo-viewer";
import { useVoiceSearch } from "@/components/use-voice-search";
import { resetSpeechRecognitionActivity } from "@/domain/speech-recognition";
import { resetVoiceSearchController } from "@/domain/voice-search-controller";

const scan = vi.hoisted(() => vi.fn());

vi.mock("@zxing/browser", () => ({
  BarcodeFormat: { UPC_A: 1, UPC_E: 2, EAN_13: 3, EAN_8: 4 },
  BrowserMultiFormatReader: class {
    possibleFormats: unknown;
    scan = scan;
  },
}));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver;
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 640 });
  scan.mockReset();
  scan.mockReturnValue({ stop: vi.fn() });
  resetVoiceSearchController();
  resetSpeechRecognitionActivity();
});

afterEach(() => {
  cleanup();
  resetVoiceSearchController();
  resetSpeechRecognitionActivity();
});

describe("PhotoViewer", () => {
  test("zooms, fits, and closes from the keyboard", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<PhotoViewer src="/photos/soup.webp" title="Soup" onClose={onClose} />);
    expect(screen.getByRole("dialog", { name: "Photo of Soup" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Zoom in" }));
    await user.click(screen.getByRole("button", { name: "Zoom out" }));
    await user.click(screen.getByRole("button", { name: "Fit" }));
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("BarcodeScanner", () => {
  test("reports a normalized product barcode and ignores a bad read", async () => {
    const onDetected = vi.fn();
    const onFailed = vi.fn();
    const stream = { getTracks: () => [] } as unknown as MediaStream;
    scan.mockImplementation((_video: unknown, callback: (result: { getText: () => string } | null, error: unknown, controls: { stop: () => void }) => void) => {
      callback({ getText: () => "not-a-barcode" }, null, { stop: vi.fn() });
      callback({ getText: () => "012345678905" }, null, { stop: vi.fn() });
      return { stop: vi.fn() };
    });
    render(<BarcodeScanner stream={stream} onDetected={onDetected} onFailed={onFailed} />);
    await waitFor(() => expect(onDetected).toHaveBeenCalledWith("012345678905"));
    expect(onFailed).not.toHaveBeenCalled();
  });

  test("reports a camera failure when playback never starts", async () => {
    HTMLMediaElement.prototype.play = vi.fn(async () => {
      throw new Error("blocked");
    });
    const onFailed = vi.fn();
    render(
      <BarcodeScanner
        stream={{ getTracks: () => [] } as unknown as MediaStream}
        onDetected={() => undefined}
        onFailed={onFailed}
      />,
    );
    await waitFor(() => expect(onFailed).toHaveBeenCalled());
  });
});

function VoiceProbe({ disabled = false }: { disabled?: boolean }) {
  const voice = useVoiceSearch({
    value: "soup",
    onChange: () => undefined,
    disabled,
    transcriptMode: "append",
    commitInterim: false,
  });
  return (
    <div>
      <p>{voice.supported ? "supported" : "unsupported"}</p>
      <p>{voice.listening ? "listening" : "idle"}</p>
      <p>{voice.status ?? "no-status"}</p>
      <p>{voice.preview ?? "no-preview"}</p>
      <button type="button" onClick={voice.toggleListening}>
        Mic
      </button>
      <button type="button" onClick={voice.stopSession}>
        Stop
      </button>
      <input aria-label="Voice field" {...voice.inputProps} />
    </div>
  );
}

describe("useVoiceSearch", () => {
  test("stays unsupported without a speech constructor and starts a session when one exists", async () => {
    const user = userEvent.setup();
    render(<VoiceProbe />);
    expect(screen.getByText("unsupported")).toBeTruthy();
    cleanup();

    class FakeRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      maxAlternatives = 1;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      onresult: ((event: { resultIndex: number; results: { length: number; 0: { isFinal: boolean; length: number; 0: { transcript: string } } } }) => void) | null =
        null;
      start() {
        this.onstart?.();
        this.onresult?.({
          resultIndex: 0,
          results: { length: 1, 0: { isFinal: false, length: 1, 0: { transcript: "stew" } } },
        });
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: FakeRecognition });
    render(<VoiceProbe />);
    expect(screen.getByText("supported")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Mic" }));
    expect(await screen.findByText("listening")).toBeTruthy();
    expect(screen.getByText("Listening…")).toBeTruthy();
    expect(screen.getByText("soup stew")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(screen.getByText("idle")).toBeTruthy();
  });
});
