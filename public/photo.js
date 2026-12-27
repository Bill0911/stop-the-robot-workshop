// The robot's photo in the aircraft workshop: a bolt that lies on a dashed outline of the size it must have.
// The drawing is exact: a bolt that fits touches the dashed line on all sides, and any other bolt leaves a gap or
// sticks out. That difference is the whole puzzle, so nothing else in the picture may hide it.
import { $, el } from "./dom.js";

const NS = "http://www.w3.org/2000/svg";
const HEAD = { width: 34, height: 72 };
const LEFT = 58; // where the bolt's body starts
const MIDDLE = 75;

function draw(tag, options, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(options)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

export function photo({ size: [thick, long], needs, colour, tilt, alt }) {
  const threads = [];
  for (let x = LEFT + 62; x < LEFT + long - 6; x += 9) threads.push(draw("line", { x1: x, x2: x - 3, y1: MIDDLE - thick / 2 + 1, y2: MIDDLE + thick / 2 - 1 }));
  return draw(
    "svg",
    { viewBox: "14 19 264 112", role: "img", "aria-label": alt },
    draw("rect", { width: 300, height: 150, fill: "#f4efe2" }),
    draw(
      "g",
      { transform: `rotate(${tilt} 150 75)` },
      draw("rect", { x: LEFT - HEAD.width, y: MIDDLE - HEAD.height / 2, width: HEAD.width, height: HEAD.height, rx: 5, fill: colour }),
      draw("rect", { x: LEFT - HEAD.width, y: MIDDLE - HEAD.height / 6, width: HEAD.width, height: HEAD.height / 3, fill: "#ffffff", opacity: 0.25 }),
      draw("rect", { x: LEFT, y: MIDDLE - thick / 2, width: long, height: thick, fill: colour }),
      draw("rect", { x: LEFT, y: MIDDLE - thick / 4, width: long, height: thick / 5, fill: "#ffffff", opacity: 0.3 }),
      draw("g", { stroke: "#1b2832", "stroke-width": 1.2, opacity: 0.35 }, ...threads),
      // Only the body has to fit, so only the body has a dashed line.
      draw("path", {
        d: `M${LEFT} ${MIDDLE - needs[0] / 2}h${needs[1]}v${needs[0]}h${-needs[1]}`,
        fill: "none",
        stroke: "#b92b25",
        "stroke-width": 1.6,
        "stroke-dasharray": "6 4",
      }),
    ),
  );
}

// The photo in the paper is a button that opens a big version.
export const photoButton = (data) =>
  el("button", { type: "button", class: "photo", "aria-label": `Zoom in. ${data.alt}`, onclick: () => zoom(data) }, photo(data), el("span", { class: "zoom", "aria-hidden": "true", text: "Tap to zoom in" }));

function zoom(data) {
  const box = $("#zoom");
  box.replaceChildren(photo(data), el("button", { type: "button", class: "primary", onclick: () => box.close(), text: "Close" }));
  box.onclick = (event) => event.target === box && box.close();
  box.showModal();
}
