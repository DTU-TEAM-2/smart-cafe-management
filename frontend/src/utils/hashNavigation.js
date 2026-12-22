import { useEffect, useState } from "react";

export function readHash() {
  return window.location.hash || "#top";
}

export function navigateHash(nextHash) {
  if (!nextHash) return;
  const normalized = nextHash.startsWith("#") ? nextHash : `#${nextHash}`;
  if ((window.location.hash || "#top") === normalized) return;
  window.location.hash = normalized;
}

export function replaceHash(nextHash) {
  if (!nextHash) return;
  const normalized = nextHash.startsWith("#") ? nextHash : `#${nextHash}`;
  if ((window.location.hash || "#top") === normalized) return;
  window.history.replaceState(window.history.state, "", normalized);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function useHashRoute() {
  const [hash, setHash] = useState(readHash);

  useEffect(() => {
    function onHashChange() {
      setHash(readHash());
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return hash;
}
