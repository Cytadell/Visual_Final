const svg = document.querySelector("#state-map");
const tooltip = document.querySelector("#state-tooltip");
const zoomIn = document.querySelector("#zoom-in");
const zoomOut = document.querySelector("#zoom-out");
const resetView = document.querySelector("#reset-view");

loadMap();

async function loadMap() {
  const errorMessage = document.querySelector("#map-error");
  if (window.location.protocol === "file:") {
    errorMessage.textContent = "Serve the project folder over HTTP to load the waitlist CSV.";
    errorMessage.hidden = false;
    return;
  }

  try {
    const csv = await d3.text(
      "../data_collection/Waitlist___Organ_by_Candidate_State_of_Residence.csv",
      { cache: "no-store" }
    );
    drawMap(parseWaitlist(csv));
  } catch (error) {
    errorMessage.hidden = false;
    console.error(error);
  }
}

function parseWaitlist(csv) {
  // The CSV's state column is unlabeled, so read the rows by column position.
  const [header = [], ...rows] = d3.csvParseRows(csv);
  const firstCountColumn = header.indexOf("All Organs");
  if (firstCountColumn === -1) throw new Error("The waitlist CSV is missing the All Organs column.");

  const organs = header.slice(firstCountColumn);
  const countsByState = new Map(rows.map(row => [
    row[0].trim(),
    new Map(organs.map((organ, index) => {
      const value = row[firstCountColumn + index]?.replaceAll(",", "").trim();
      const count = Number(value);
      return [organ, value && Number.isSafeInteger(count) && count >= 0 ? count : undefined];
    }))
  ]));
  return { organs, countsByState };
}

function drawMap({ organs, countsByState }) {
  const width = 1000;
  const height = 650;
  const maxZoom = 16;
  const map = d3.select(svg);
  const geography = map.append("g");
  const states = topojson.feature(waitlistTopology, waitlistTopology.objects.states);
  const projection = d3.geoAlbersUsa().fitExtent([[30, 40], [width - 30, height - 24]], states);
  const path = d3.geoPath(projection);
  const organFilter = document.querySelector("#organ-filter");
  organFilter.replaceChildren(...organs.map(organ => new Option(organ, organ)));
  const countFor = state => countsByState.get(state.properties.name)?.get(organFilter.value);
  const formatCount = new Intl.NumberFormat("en-US");
  // Spread out the colors at the lower end so smaller waitlists remain distinguishable.
  const color = d3.scaleSequentialSqrt(d3.interpolateBlues);
  const legendColors = d3.quantize(color.interpolator(), 11).join(", ");
  const legendScale = document.querySelector(".legend-scale");
  const legendMax = document.querySelector("#legend-max");
  const legendMissing = document.querySelector("#legend-missing");

  let interacting = false;
  const statePaths = geography.selectAll("path")
    .data(states.features)
    .join("path")
    .attr("class", "state")
    .attr("d", path)
    .on("pointerenter", (event, state) => {
      if (interacting || event.pointerType === "touch") return;
      const count = countFor(state);
      const label = count === 1 ? "candidate" : "candidates";
      const description = count === undefined ? "No data" : `${formatCount.format(count)} waitlisted ${label}`;
      tooltip.textContent = `${state.properties.name} · ${organFilter.value}\n${description}`;
      tooltip.hidden = false;
      positionTooltip(event);
    })
    .on("pointermove", positionTooltip)
    .on("pointerleave pointercancel", () => { tooltip.hidden = true; });

  function updateWaitlist() {
    const maxCount = d3.max(states.features, countFor) ?? 0;
    color.domain([0, maxCount || 1]);
    statePaths.attr("fill", state => {
      const count = countFor(state);
      return count === undefined ? "var(--no-data-fill)" : color(count);
    });
    legendScale.style.background = maxCount ? `linear-gradient(90deg, ${legendColors})` : color(0);
    legendMax.textContent = formatCount.format(maxCount);
    legendMissing.hidden = states.features.every(state => countFor(state) !== undefined);
    tooltip.hidden = true;
  }

  updateWaitlist();
  organFilter.addEventListener("change", updateWaitlist);
  organFilter.disabled = false;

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
