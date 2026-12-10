import { useEffect, useState } from "react";
import type { CompanionClient } from "../companionClient";
import { previewDataUrl } from "../lib/previewDataUrl";

/** Input preview frame for ConnectedScreen — clears on disconnect, not only on hide. */
export function useInputPreviewUrl(client: CompanionClient) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    return client.onMessage((env) => {
      if (env.type === "input.preview.frame") {
        setPreviewUrl(previewDataUrl(env.payload?.dataUrl));
      } else if (env.type === "input.preview.cleared") {
        setPreviewUrl(null);
      }
    });
  }, [client]);

  useEffect(
    () =>
      client.onStatus((next) => {
        if (next !== "connected" && next !== "reconnecting") {
          setPreviewUrl(null);
        }
      }),
    [client],
  );

  return previewUrl;
}