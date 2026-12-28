"use client";

import { useEffect, useRef } from "react";

export default function TripAdvisorWidget() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const existingScript = container.querySelector<HTMLScriptElement>(
      'script[src*="jscache.com/wejs"]'
    );
    if (existingScript) {
      existingScript.remove();
    }

    const script = document.createElement("script");
    script.async = true;
    script.src =
      "https://www.jscache.com/wejs?wtype=rated&uniq=665&locationId=34255104&lang=en_US&display_version=2";
    script.setAttribute("data-loadtrk", "");
    script.onload = function () {
      (script as HTMLScriptElement & { loadtrk?: boolean }).loadtrk = true;
    };
    container.appendChild(script);

    return () => {
      script.remove();
    };
  }, []);

  return (
    <div ref={containerRef} className="inline-flex items-center justify-center">
      <div id="TA_rated665" className="TA_rated">
        <ul id="vPaOcXy" className="TA_links ywTpGS">
          <li id="qBun50iIdM4" className="HOvGfeiUn">
            <a
              target="_blank"
              rel="noopener noreferrer"
              href="https://www.tripadvisor.com/Attraction_Review-g293962-d34255104-Reviews-Nilathra_Collection-Colombo_Western_Province.html"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://www.tripadvisor.com/img/cdsi/img2/badges/ollie-11424-2.gif"
                alt="TripAdvisor"
              />
            </a>
          </li>
        </ul>
      </div>
    </div>
  );
}
