// ==UserScript==
// @name         Police Autopicker (Block-of-5 logic + Filters + Preferred Weighting)
// @namespace    http://tampermonkey.net/
// @version      5.0
// @description  Search YouTube then auto-pick a police video using block-of-5 logic without freezing.
// @match        https://www.youtube.com/*
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    /****************************************************
     *                    SETTINGS
     ****************************************************/
    const BANNED_TERMS = [
        "news","death","dies","fatal","kills","killed","dead","react","reaction","gameplay","game","xqc",
        "report","breaking","abc","inside edition","insideedition",
        "fox","cnn","nbc","cbs","msnbc"
    ];

    const PREFERRED = [
        "Code Blue Cam",
        "Real World Police",
        "EWU Bodycam",
        "Audit The Audit",
        "Law&Crime Network"
    ];

    const KEYWORDS = [
        "police bodycam",
        "cop bodycam",
        "dashcam police",
        "state trooper chase",
        "officer dashcam",
        "bodycam arrest",
        "foot chase police",
        "first amendment audit",
        "high speed police chase"
    ];

    let usedQueries = [];
    const WATCH_KEY = "police_autopicker_watched";

    function getWatched() {
        return JSON.parse(localStorage.getItem(WATCH_KEY) || "[]");
    }
    function addWatched(id) {
        const w = getWatched();
        if (!w.includes(id)) {
            w.push(id);
            localStorage.setItem(WATCH_KEY, JSON.stringify(w));
        }
    }

    /****************************************************
     *      Build a random search query (with filters)
     ****************************************************/
    function buildSearch() {
        const usePreferred = Math.random() < 0.6;
        let q = usePreferred
            ? `"${PREFERRED[Math.floor(Math.random()*PREFERRED.length)]}"`
            : KEYWORDS[Math.floor(Math.random()*KEYWORDS.length)];

        // avoid repeats
        if (usedQueries.includes(q)) {
            for (let i = 0; i < 20; i++) {
                const tryQ = KEYWORDS[Math.floor(Math.random()*KEYWORDS.length)];
                if (!usedQueries.includes(tryQ)) {
                    q = tryQ;
                    break;
                }
            }
        }

        usedQueries.push(q);

        const banned = BANNED_TERMS.map(t => `-${t}`).join(" ");
        return encodeURIComponent(`${q} ${banned}`);
    }

    /****************************************************
     *          Button UI (bottom center)
     ****************************************************/
    function makeButton() {
        if (document.getElementById("polRandBtn")) return;

        const btn = document.createElement("div");
        btn.id = "polRandBtn";
        btn.innerText = "🚔 Random Police Video";
        btn.style.position = "fixed";
        btn.style.left = "50%";
        btn.style.bottom = "25px";
        btn.style.transform = "translateX(-50%)";
        btn.style.padding = "12px 20px";
        btn.style.zIndex = "99999";
        btn.style.background = "black";
        btn.style.color = "white";
        btn.style.border = "2px solid white";
        btn.style.borderRadius = "10px";
        btn.style.cursor = "pointer";
        btn.style.fontWeight = "bold";
        btn.style.userSelect = "none";

        // flashing red/blue border
        setInterval(() => {
            btn.style.borderColor = Math.random() < 0.5 ? "red" : "blue";
            btn.style.color = Math.random() < 0.5 ? "red" : "blue";
        }, 500);

        btn.onclick = runSearch;
        document.body.appendChild(btn);
    }

    /****************************************************
     *            Fullscreen hide button
     ****************************************************/
    document.addEventListener("fullscreenchange", () => {
        const btn = document.getElementById("polRandBtn");
        if (!btn) return;
        btn.style.display = document.fullscreenElement ? "none" : "block";
    });

    /****************************************************
     *                Hotkeys (P & R)
     ****************************************************/
    document.addEventListener("keydown", (e) => {
        if (!location.href.includes("youtube.com")) return;

        if (e.key.toLowerCase() === "p") runSearch();
        if (e.key.toLowerCase() === "r") {
            localStorage.removeItem(WATCH_KEY);
            usedQueries = [];
            alert("Reset watched list + query list!");
        }
    });

    /****************************************************
     *            Step 1: Navigate to search page
     ****************************************************/
    function runSearch() {
        const q = buildSearch();
        window.location.href = `https://www.youtube.com/results?search_query=${q}`;
    }

    /****************************************************
     *          Step 2: When on results page,
     *      apply block-of-5 picking logic
     ****************************************************/
    async function autoPick() {
        if (!location.href.includes("/results?search_query=")) return;

        // wait for YouTube to load results
        let tries = 0;
        while (document.querySelectorAll("ytd-video-renderer").length === 0 && tries < 50) {
            await new Promise(r => setTimeout(r, 100));
            tries++;
        }

        const results = [...document.querySelectorAll("ytd-video-renderer")];
        if (!results.length) return;

        const watched = getWatched();

        // PROCESS IN BLOCKS OF 5
        for (let i = 0; i < results.length; i += 5) {
            const block = results.slice(i, i + 5);

            // Extract metadata
            const vids = block.map(vid => {
                const linkEl = vid.querySelector("#video-title");
                const chanEl = vid.querySelector("#channel-name");
                if (!linkEl) return null;

                const url = linkEl.href;
                const id = new URL(url).searchParams.get("v");
                const title = linkEl.innerText.toLowerCase();
                const chan = (chanEl?.innerText || "").trim();

                return {
                    element: vid,
                    url,
                    id,
                    title,
                    channel: chan
                };
            }).filter(Boolean);

            // Ban news/death/etc
            const clean = vids.filter(v =>
                !BANNED_TERMS.some(b => v.title.includes(b) || v.channel.toLowerCase().includes(b))
            );

            // separate preferred + non-preferred
            const preferredUnwatched = clean.filter(v =>
                PREFERRED.some(p => v.channel.includes(p)) && !watched.includes(v.id)
            );

            if (preferredUnwatched.length > 0) {
                const picked = preferredUnwatched[Math.floor(Math.random()*preferredUnwatched.length)];
                addWatched(picked.id);
                window.location.href = picked.url;
                return;
            }

            // then non-preferred but clean unwatched
            const normalUnwatched = clean.filter(v => !watched.includes(v.id));
            if (normalUnwatched.length > 0) {
                const picked = normalUnwatched[Math.floor(Math.random()*normalUnwatched.length)];
                addWatched(picked.id);
                window.location.href = picked.url;
                return;
            }

            // else continue to next block
        }

        // If we got here: All results exhausted → new search
        runSearch();
    }

    /****************************************************
     *                     INIT
     ****************************************************/
    function init() {
        makeButton();
        autoPick();
    }

    init();

})();
\
