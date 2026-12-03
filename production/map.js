const svg = document.querySelector("#state-map");
const tooltip = document.querySelector("#state-tooltip");
const zoomIn = document.querySelector("#zoom-in");
const zoomOut = document.querySelector("#zoom-out");
const resetView = document.querySelector("#reset-view");

try {
  drawMap();
} catch (error) {
  document.querySelector("#map-error").hidden = false;
  console.error(error);
}

function drawMap() {
  const width = 1000;
  const height = 650;
  const maxZoom = 16;
  const map = d3.select(svg);
  const geography = map.append("g");
  const states = topojson.feature(waitlistTopology, waitlistTopology.objects.states);
  const projection = d3.geoAlbersUsa().fitExtent([[30, 40], [width - 30, height - 24]], states);
  const path = d3.geoPath(projection);
  const maxCount = d3.max(states.features, state => state.properties.count);
  const formatCount = new Intl.NumberFormat("en-US");
  // Spread out the colors at the lower end so smaller waitlists remain distinguishable.
  const color = d3.scaleSequentialSqrt(d3.interpolateBlues).domain([0, maxCount]);
  const legendColors = d3.quantize(color.interpolator(), 11).join(", ");
  document.querySelector(".legend-scale").style.background = `linear-gradient(90deg, ${legendColors})`;
  document.querySelector("#legend-max").textContent = formatCount.format(maxCount);

  let interacting = false;
  geography.selectAll("path")
    .data(states.features)
    .join("path")
    .attr("class", "state")
    .attr("d", path)
    .attr("fill", state => color(state.properties.count))
    .on("pointerenter", (event, state) => {
      if (interacting || event.pointerType === "touch") return;
      const { name, count } = state.properties;
      tooltip.textContent = `${name}\n${formatCount.format(count)} waitlisted candidates`;
      tooltip.hidden = false;
      positionTooltip(event);
    })
    .on("pointermove", positionTooltip)
    .on("pointerleave pointercancel", () => { tooltip.hidden = true; });

  const zoom = d3.zoom()
    .scaleExtent([1, maxZoom])
    .on("start", () => {
      interacting = true;
      tooltip.hidden = true;
    })
    .on("zoom", ({ transform }) => {
      geography.attr("transform", transform);
      zoomIn.disabled = transform.k >= maxZoom;
      zoomOut.disabled = transform.k <= 1;
      resetView.disabled = transform.k === 1 && transform.x === 0 && transform.y === 0;
    })
    .on("end", () => { interacting = false; });

  function resizeMap() {
    const { width: screenWidth, height: screenHeight } = svg.getBoundingClientRect();
    if (!screenWidth || !screenHeight) return;

    // Keep the map centered while letting the viewBox fill the entire panning surface.
    const scale = Math.min(screenWidth / width, screenHeight / height);
    const viewWidth = screenWidth / scale;
    const viewHeight = screenHeight / scale;
    const x = (width - viewWidth) / 2;
    const y = (height - viewHeight) / 2;
    const extent = [[x, y], [x + viewWidth, y + viewHeight]];
    map.attr("viewBox", [x, y, viewWidth, viewHeight].join(" "));
    zoom.extent(extent).translateExtent(extent);
    map.call(zoom.translateBy, 0, 0);
  }

  map.call(zoom);
  resizeMap();
  new ResizeObserver(resizeMap).observe(svg);

  zoomIn.addEventListener("click", () => map.call(zoom.scaleBy, 1.5));
  zoomOut.addEventListener("click", () => map.call(zoom.scaleBy, 1 / 1.5));
  resetView.addEventListener("click", () => map.call(zoom.transform, d3.zoomIdentity));

  const panOffsets = {
    ArrowLeft: [80, 0], ArrowRight: [-80, 0],
    ArrowUp: [0, 80], ArrowDown: [0, -80]
  };
  svg.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key in panOffsets) {
      const [x, y] = panOffsets[event.key];
      const scale = d3.zoomTransform(svg).k;
      map.call(zoom.translateBy, x / scale, y / scale);
    } else if (event.key === "+" || event.key === "=") {
      map.call(zoom.scaleBy, 1.5);
    } else if (event.key === "-") {
      map.call(zoom.scaleBy, 1 / 1.5);
    } else {
      return;
    }
    event.preventDefault();
  });
}

function positionTooltip(event) {
  if (tooltip.hidden) return;
  const gap = 12;
  const left = Math.min(event.clientX + gap, window.innerWidth - tooltip.offsetWidth - gap);
  const top = Math.min(event.clientY + gap, window.innerHeight - tooltip.offsetHeight - gap);
  tooltip.style.left = `${Math.max(gap, left)}px`;
  tooltip.style.top = `${Math.max(gap, top)}px`;
}
