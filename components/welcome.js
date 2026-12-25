"use client";

import { useEffect, useLayoutEffect, useState } from "react";

const DURATION = 3100;

export function WelcomeUsama() {
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useLayoutEffect(() => {
    setVisible(true);
  }, []);

  useEffect(() => {
    if (!visible || leaving) return undefined;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hold = window.setTimeout(() => setLeaving(true), reduce ? 1200 : DURATION);
    return () => window.clearTimeout(hold);
  }, [visible, leaving]);

  useEffect(() => {
    if (!leaving) return undefined;
    const done = window.setTimeout(() => setVisible(false), 700);
    return () => window.clearTimeout(done);
  }, [leaving]);

  function finish() {
    setLeaving(true);
  }

  if (!visible) return null;

  return (
    <div
      className={`splash ${leaving ? "done" : ""}`}
      role="img"
      aria-label="M.Usama order sheet, designed by Muhammad Usama"
      onClick={finish}
    >
      <button
        className="sp-skip"
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          finish();
        }}
      >
        Skip
      </button>

      <div className="emblem-wrap">
        <span className="pulse" />
        <span className="pulse p2" />
        <div className="emblem">
          <svg width="84" height="84" viewBox="0 0 100 100" aria-hidden="true">
            <path className="mu" pathLength="1" d="M18 72 V30 L34 52 L50 30 V58 Q50 72 62 72 Q74 72 74 58 V40" />
            <path className="drop" d="M84 10 C84 10 75 21 75 27 a9 9 0 0 0 18 0 C93 21 84 10 84 10z" />
          </svg>
        </div>
      </div>

      <div className="sp-title">M.Usama</div>
      <div className="sp-sub">Order sheet</div>
      <div className="sp-bar">
        <i />
      </div>

      <div className="sp-credit">
        <span>Designed by</span>
        <b>Muhammad Usama</b>
      </div>
    </div>
  );
}
