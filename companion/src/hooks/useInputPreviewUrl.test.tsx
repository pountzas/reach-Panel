import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CompanionClient, ConnectionStatus } from "../companionClient";
import type { Envelope } from "../protocol";
import { useInputPreviewUrl } from "./useInputPreviewUrl";

type StatusListener = (status: ConnectionStatus, detail?: string) => void;
type MessageListener = (env: Envelope) => void;

function createMockClient() {
  const statusListeners = new Set<StatusListener>();
  const messageListeners = new Set<MessageListener>();

  const client = {
    onStatus(listener: StatusListener) {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    onMessage(listener: MessageListener) {
      messageListeners.add(listener);
      return () => {
        messageListeners.delete(listener);
      };
    },
    emitStatus(status: ConnectionStatus) {
      for (const listener of statusListeners) {
        listener(status);
      }
    },
    emitPreviewFrame(dataUrl: string) {
      const env: Envelope = {
        v: 1,
        type: "input.preview.frame",
        payload: { dataUrl },
      };
      for (const listener of messageListeners) {
        listener(env);
      }
    },
    getStatus() {
      return "connected" as ConnectionStatus;
    },
  };

  return client as unknown as CompanionClient & {
    emitStatus: (status: ConnectionStatus) => void;
    emitPreviewFrame: (dataUrl: string) => void;
  };
}

describe("ConnectedScreen input preview", () => {
  it("does not show a stale frame after disconnected then connected again", () => {
    const client = createMockClient();
    const staleFrame = "data:image/jpeg;base64,abc";
    const { result } = renderHook(() => useInputPreviewUrl(client));

    act(() => {
      client.emitPreviewFrame(staleFrame);
    });
    expect(result.current).toBe(staleFrame);

    act(() => {
      client.emitStatus("disconnected");
    });
    expect(result.current).toBeNull();

    act(() => {
      client.emitStatus("connected");
    });
    expect(result.current).toBeNull();
  });
});