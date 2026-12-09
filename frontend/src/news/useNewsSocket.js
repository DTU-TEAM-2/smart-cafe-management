import { useEffect, useRef, useState } from "react";

const readyTimeoutMs = 15000;
const resumeReconnectAfterMs = 60000;
const minHeartbeatMs = 5000;
const maxHeartbeatMs = 300000;
const heartbeatGraceMs = 10000;

export default function useNewsSocket(authorization, account, onUnauthorized) {
  const [revision, setRevision] = useState(0);
  const [connection, setConnection] = useState(null);
  const retry = useRef({ failures: 0, after: 0 });
  useEffect(() => {
    if (account?.role !== "STAFF" || !authorization) return;
    let socket, timer, readyTimer, livenessTimer, stopped = false, awaitingIdentity = false;
    let lastFrameMono = null, lastFrameWall = null;
    let heartbeatMs = null;
    const report = status => setConnection({ account, authorization, status });
    function markFrame() {
      lastFrameMono = performance.now();
      lastFrameWall = Date.now();
    }
    function retire() {
      lastFrameMono = null;
      lastFrameWall = null;
      heartbeatMs = null;
      clearTimeout(readyTimer);
      clearTimeout(livenessTimer);
      if (!socket) return;
      socket.onopen = socket.onmessage = socket.onclose = null;
      if (socket.readyState < WebSocket.CLOSING) socket.close();
      socket = null;
    }
    function disconnected(code) {
      retire();
      report("offline");
      const delay = Math.min(30000, 1000 * 2 ** Math.min(retry.current.failures++, 5));
      // Backoff uses elapsed time so system clock corrections cannot change its duration.
      retry.current.after = performance.now() + delay;
      // A fresh account response restarts this effect only if it still confirms STAFF.
      if (code === 1008) {
        awaitingIdentity = true;
        onUnauthorized();
        return;
      }
      scheduleConnect();
    }
    function connect() {
      if (stopped || !navigator.onLine) return;
      report("connecting");
      let current;
      try {
        current = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/v1/news/events`);
      } catch {
        disconnected();
        return;
      }
      socket = current;
      const ownsSocket = () => !stopped && socket === current;
      let readyAt = null;
      const livenessWindow = () => heartbeatMs * 2 + heartbeatGraceMs;
      function armLiveness() {
        clearTimeout(livenessTimer);
        if (heartbeatMs === null) return;
        livenessTimer = setTimeout(() => { if (ownsSocket()) disconnected(); }, livenessWindow());
      }
      readyTimer = setTimeout(() => { if (ownsSocket()) disconnected(); }, readyTimeoutMs);
      current.onopen = () => {
        if (!ownsSocket()) return;
        try { current.send(authorization); }
        catch { disconnected(); }
      };
      current.onmessage = event => {
        if (!ownsSocket()) return;
        try {
          const frame = JSON.parse(event.data);
          const type = frame?.type;
          if (type === "READY" && readyAt === null) {
            markFrame();
            readyAt = lastFrameMono;
            heartbeatMs = Number.isSafeInteger(frame.heartbeatIntervalMs)
              && frame.heartbeatIntervalMs >= minHeartbeatMs
              && frame.heartbeatIntervalMs <= maxHeartbeatMs
              ? frame.heartbeatIntervalMs : null;
            clearTimeout(readyTimer);
            armLiveness();
            report("ready");
            setRevision(value => value + 1);
          } else if (readyAt !== null && (type === "HEARTBEAT" || type === "NEWS_CHANGED")) {
            markFrame();
            armLiveness();
            // READY alone cannot distinguish a healthy stream from a repeatedly failing one.
            if (lastFrameMono - readyAt >= (heartbeatMs === null ? readyTimeoutMs : livenessWindow())) {
              retry.current = { failures: 0, after: 0 };
            }
            if (type === "NEWS_CHANGED") setRevision(value => value + 1);
          }
        } catch { /* Unknown server frames carry no UI authority. */ }
      };
      current.onclose = event => {
        if (!ownsSocket()) return;
        // Legacy peers may stay healthy without sending any application frames.
        if (heartbeatMs === null && readyAt !== null && performance.now() - readyAt >= readyTimeoutMs) {
          retry.current = { failures: 0, after: 0 };
        }
        disconnected(event.code);
      };
    }
    function scheduleConnect() {
      clearTimeout(timer);
      if (navigator.onLine && !awaitingIdentity && !socket) {
        timer = setTimeout(connect, Math.max(0, retry.current.after - performance.now()));
      }
    }
    function onOffline() {
      clearTimeout(timer);
      retire();
      report("offline");
    }
    function onResume() {
      if (document.visibilityState !== "visible" || !navigator.onLine || lastFrameMono === null) return;
      const staleAfterMs = heartbeatMs !== null ? heartbeatMs + heartbeatGraceMs : resumeReconnectAfterMs;
      // Compare both monotonic and wall-clock time because monotonic clocks can pause during device sleep.
      if (performance.now() - lastFrameMono < staleAfterMs && Date.now() - lastFrameWall < staleAfterMs) return;
      // The connection can look open after the network path stopped forwarding frames.
      retire();
      report("offline");
      scheduleConnect();
    }
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", scheduleConnect);
    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onResume);
    scheduleConnect();
    return () => {
      stopped = true;
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", scheduleConnect);
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onResume);
      clearTimeout(timer);
      retire();
    };
  }, [authorization, account, onUnauthorized]);
  return { revision, connection: connection && connection.account === account && connection.authorization === authorization
    ? connection.status : "offline" };
}
