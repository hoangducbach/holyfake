import WebSocket from "ws";
import type { Connect } from "./live-hub";

/** CoinGecko's stream. The key goes in a header, so it never appears in a URL or a log line. */
export const STREAM_URL = "wss://stream.coingecko.com/v1";

/**
 * Opens the upstream socket for the hub. `ws` answers protocol pings with pongs by itself; text
 * frames, including CoinGecko's `{"type":"ping"}` messages, go to the hub. `close` terminates at
 * once, and the hub ignores events of a socket it has let go.
 */
export function wsConnect(apiKey: string): Connect {
  return (handlers) => {
    const ws = new WebSocket(STREAM_URL, { headers: { "x-cg-pro-api-key": apiKey } });
    let closed = false;
    const closeOnce = (info: { code: number; httpStatus?: number }) => {
      if (closed) return;
      closed = true;
      handlers.onClose(info);
    };
    ws.on("open", () => handlers.onOpen());
    ws.on("message", (data, isBinary) => {
      if (!isBinary) handlers.onText(data.toString());
    });
    ws.on("ping", () => handlers.onAlive());
    ws.on("pong", () => handlers.onAlive());
    ws.on("unexpected-response", (request, response) => {
      response.resume();
      request.destroy();
      closeOnce({ code: 1006, httpStatus: response.statusCode });
    });
    // The error text carries the URL at most, never the header. The close event follows.
    ws.on("error", () => {});
    ws.on("close", (code) => closeOnce({ code }));
    return {
      send: (text) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(text);
      },
      close: () => ws.terminate(),
    };
  };
}
