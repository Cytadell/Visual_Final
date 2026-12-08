const svg = document.querySelector("#state-map");
const tooltip = document.querySelector("#state-tooltip");
const metricFilter = document.querySelector("#metric-filter");
const organFilter = document.querySelector("#organ-filter");
const statusMessage = document.querySelector("#map-status");
const individualOrgans = ["Kidney", "Liver", "Heart", "Lung"];
const allOrgans = "All";
const displayedOrgans = [allOrgans, ...individualOrgans];
const residenceCategories = [
  { key: "inState", label: "In state" },
  { key: "outOfState", label: "Out of state" }
];
const calloutPositions = new Map([
  ["Vermont", [867, 102]],
  ["New Hampshire", [902, 86]],
  ["Massachusetts", [975, 164]],
  ["Rhode Island", [975, 195]],
  ["Connecticut", [954, 219]],
  ["New Jersey", [930, 246]],
  ["Delaware", [928, 275]],
  ["Maryland", [920, 306]],
  ["District of Columbia", [913, 340]]
]);

const metrics = {
  total: {
    label: "Total waitlist",
    description: "Waitlists at centers in each state include residents and nonresidents.",
    palette: ["#f7f1ff", "#d9c1fa", "#a477e3", "#6e36ad", "#350866"],
    darkPalette: ["#322545", "#513968", "#7957a2", "#aa82d9", "#e3c9ff"]
  },
  outOfState: {
    label: "Out-of-state waitlist",
    description: "Waitlists at centers in each state count people who live in another state.",
    palette: ["#fff1f7", "#f8b0d5", "#e65ba7", "#b91b77", "#70033c"],
    darkPalette: ["#392537", "#623354", "#93477b", "#cf6eac", "#ffc4e8"]
  },
  residentOutOfState: {
    label: "Residents listed out of state",
    description: "Out-of-state listings by residents’ home state. People can count more than once.",
    populationLabel: "home-state residents",
    countLabel: " waitlist records",
    palette: ["#edf9f6", "#afe3d7", "#52b9a6", "#177c74", "#06403d"],
    darkPalette: ["#203631", "#2c554e", "#408676", "#6cbca8", "#b9f0df"]
  }
};
const formatCount = new Intl.NumberFormat("en-US");
const formatRate = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const formatShare = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });

loadMap();

async function loadMap() {
  if (window.location.protocol === "file:") {
    statusMessage.textContent = "Open Model C through the repository’s local HTTP server to load its data.";
    return;
  }

  const dataRoot = "../../data_collection/";
  const assetRoot = "../../production/assets/";
  try {
    const [population, locations, totals, residence] = await Promise.all([
      d3.csv(assetRoot + "population-2025.csv", row => ({ ...row, population: Number(row.population) })),
      d3.csv(dataRoot + "transplant_center_coordinates.csv"),
      d3.text(dataRoot + "Waitlist___Organ_by_Transplant_Center.csv"),
      d3.text(dataRoot + "Waitlist___Organ_by_Transplant_Center,_Candidate_State_of_Residence (1).csv")
    ]);
    drawMap(population, summarizeWaitlists(population, locations, totals, residence));
    statusMessage.hidden = true;
  } catch (error) {
    statusMessage.textContent = "The map could not load. Check that the local waitlist, center, and population files are available.";
    console.error(error);
  }
}

function readOrganTable(csv) {
  // The exports leave the program and residence headers blank.
  const [header = [], ...rows] = d3.csvParseRows(csv);
  const start = header.indexOf("All Organs");
  if (start < 0) throw new Error("The waitlist table has no All Organs column.");
  return { rows, columns: new Map(header.slice(start).map((organ, i) => [organ, start + i])) };
}

function readCount(cell) {
  const digits = cell?.replaceAll(",", "").trim();
  if (!digits || !/^\d+$/.test(digits)) return undefined;
  const count = Number(digits);
  return Number.isSafeInteger(count) ? count : undefined;
}

function summarizeWaitlists(population, locations, totalsCsv, residenceCsv) {
  const totals = readOrganTable(totalsCsv);
  const residence = readOrganTable(residenceCsv);
  const regionNames = new Map(population.map(region => [region.code, region.name]));
  const knownResidences = new Set(regionNames.values());
  const centersByCode = new Map(locations.map(row => {
    const code = row.center_code.trim();
    const longitude = Number(row.longitude);
    const latitude = Number(row.latitude);
    const coordinates = row.longitude.trim() && row.latitude.trim()
      && Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90
      ? [longitude, latitude] : undefined;
    return [code, {
      code, coordinates,
      name: row.center_name.trim() || code,
      state: regionNames.get(row.state.trim())
    }];
  }));
  const totalsByCenter = new Map();
  const centerCode = label => label.trim().split(/\s+/, 1)[0];

  for (const row of totals.rows) {
    const label = row[0]?.trim();
    if (!label || label === "All Centers") continue;
    const code = centerCode(label);
    if (!centersByCode.get(code)?.state) throw new Error("Missing center location for " + code);
    if (totalsByCenter.has(code)) throw new Error("Duplicate waitlist total for " + code);
    totalsByCenter.set(code, row);
  }

  const residenceByCenter = new Map();
  let activeCenter;
  for (const row of residence.rows) {
    const label = row[0]?.trim();
    if (label) activeCenter = label === "All Centers" ? undefined : centerCode(label);
    if (!activeCenter) continue;

    // The CSV lists each center's code on its first row, followed by residence rows.
    if (!totalsByCenter.has(activeCenter)) throw new Error("Missing waitlist total for " + activeCenter);
    if (!residenceByCenter.has(activeCenter)) {
      residenceByCenter.set(activeCenter, { inState: [], outOfState: [], unassigned: [] });
    }
    const group = residenceByCenter.get(activeCenter);
    const name = row[1]?.trim();
    if (name === "All Patient States") {
      group.subtotal = row;
    } else if (name === centersByCode.get(activeCenter).state) {
      group.inState.push(row);
    } else if (knownResidences.has(name)) {
      group.outOfState.push(row);
    } else if (name) {
      group.unassigned.push(row);
    }
  }

  const centersByState = d3.group(centersByCode.values(), center => center.state);
  for (const center of centersByCode.values()) {
    const row = totalsByCenter.get(center.code);
    center.waitlist = new Map(individualOrgans.map(organ => [organ, readCount(row?.[totals.columns.get(organ)])]));
    center.waitlist.set(allOrgans, sumCounts([...center.waitlist.values()]));
    const group = residenceByCenter.get(center.code);
    center.residence = new Map(individualOrgans.map(organ => [
      organ, readResidenceBreakdown(group, residence.columns.get(organ), center.waitlist.get(organ))
    ]));
    const breakdowns = [...center.residence.values()];
    if (breakdowns.every(Boolean)) {
      center.residence.set(allOrgans, Object.fromEntries(residenceCategories.map(({ key }) => [
        key, sumCounts(breakdowns.map(counts => counts[key]))
      ])));
    }
  }

  // Each cross-state row belongs to the center state in the destination view
  // and to the candidate's residence in the origin view.
  const outOfStateRows = Array.from(residenceByCenter.values()).flatMap(group => group.outOfState);
  const originCountsByOrgan = new Map();
  for (const organ of individualOrgans) {
    // An incomplete center breakdown can omit listings from any origin.
    if (Array.from(centersByCode.values()).some(center => !center.residence.get(organ))) continue;
    const column = residence.columns.get(organ);
    originCountsByOrgan.set(organ, d3.rollup(
      outOfStateRows, rows => d3.sum(rows, row => readCount(row[column])), row => row[1].trim()
    ));
  }

  const countsByState = new Map();
  for (const name of knownResidences) {
    const centers = centersByState.get(name) ?? [];
    const countsByOrgan = new Map();
    for (const organ of displayedOrgans) {
      const centerTotals = centers.map(center => center.waitlist.get(organ));
      const breakdowns = centers.map(center => center.residence.get(organ));
      const breakdown = Object.fromEntries(residenceCategories.map(({ key }) => [
        key, sumCounts(breakdowns.map(counts => counts?.[key]))
      ]));
      countsByOrgan.set(organ, {
        total: sumCounts(centerTotals),
        residentOutOfState: sumCounts((organ === allOrgans ? individualOrgans : [organ]).map(sourceOrgan => {
          const originCounts = originCountsByOrgan.get(sourceOrgan);
          return originCounts ? (originCounts.get(name) ?? 0) : undefined;
        })),
        ...breakdown
      });
    }
    countsByState.set(name, countsByOrgan);
  }
  return { countsByState, centersByState };
}

function sumCounts(counts) {
  return counts.includes(undefined) ? undefined : d3.sum(counts);
}

function readResidenceBreakdown(group, column, total) {
  const subtotal = readCount(group?.subtotal?.[column]);
  if (subtotal === undefined || subtotal !== total) return undefined;
  const breakdown = Object.fromEntries(residenceCategories.map(({ key }) => [
    key, sumCounts(group[key].map(row => readCount(row[column])))
  ]));
  const unassigned = sumCounts(group.unassigned.map(row => readCount(row[column])));
  if (sumCounts([breakdown.inState, breakdown.outOfState, unassigned]) !== subtotal) return undefined;
  return breakdown;
}

function drawMap(population, { countsByState, centersByState }) {
  const map = d3.select(svg);
  const geography = map.append("g");
  const states = topojson.feature(waitlistTopology, waitlistTopology.objects.states);
  const path = d3.geoPath(d3.geoAlbersUsa().fitExtent([[12, 16], [986, 606]], states));
  const insetPath = d3.geoPath(d3.geoMercator().fitExtent([[887, 552], [980, 587]], puertoRicoBoundary));
  const regions = [...states.features, puertoRicoBoundary].map(feature => {
    const name = feature.properties.name;
    const featurePath = feature === puertoRicoBoundary ? insetPath : path;
    const anchor = featurePath.centroid(feature);
    return {
      name, feature, anchor,
      marker: calloutPositions.get(name) ?? anchor,
      path: featurePath(feature),
      centers: centersByState.get(name) ?? []
    };
  });
  const populationByName = new Map(population.map(region => [region.name, region.population]));

  geography.append("rect").attr("class", "map-inset")
    .attr("x", 875).attr("y", 540).attr("width", 117).attr("height", 76).attr("rx", 5);
  geography.append("text").attr("class", "map-inset-label")
    .attr("x", 933.5).attr("y", 603).attr("text-anchor", "middle").text("Puerto Rico");

  const organIcons = { All: "body", Kidney: "kidneys", Liver: "liver", Heart: "heart-organ", Lung: "lungs" };
  // Keep a simple outline visible while the SVG files load or if they are unavailable.
  const fallbackIcons = {
    All: "M12 10v6m-5 6 2-6V9m6 0v7l2 6M4 13l2-5h12l2 5M14 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
    Kidney: "M7 4c4 0 4 5 2 7s0 5-3 6C1 18 1 4 7 4Zm10 0c-4 0-4 5-2 7s0 5 3 6c5 1 5-13-1-13ZM9 11c2 0 2 3 2 8m4-8c-2 0-2 3-2 8",
    Liver: "M3 9c1-4 5-5 9-4l9 1c2 0 2 3 0 4l-5 2c-3 1-4 6-9 7-3 1-5-1-4-4Zm10-4c-1 3-1 6 2 8",
    Heart: "M8 8V4c0-2 4-2 4 0v3m2 1V5c0-2 4-2 4 0v5M7 8c-4 3-3 8 1 11l5 3c4 0 7-5 7-8 0-5-6-7-10-6Zm4 2c2 1 3 3 2 6",
    Lung: "M12 3v6m0 0-4 4m4-4 4 4M8 6C4 5 2 13 2 17c0 3 6 2 7 0V7c0-1-1-1-1-1Zm8 0c4-1 6 7 6 11 0 3-6 2-7 0V7c0-1 1-1 1-1Z"
  };
  const svgNamespace = "http://www.w3.org/2000/svg";
  document.querySelector("#organ-options").replaceChildren(...displayedOrgans.map(organ => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "organ";
    input.value = organ;
    input.checked = organ === allOrgans;
    if (organ === allOrgans) {
      const scope = "Combines Kidney, Liver, Heart, and Lung listings.";
      label.title = scope;
      input.setAttribute("aria-description", scope);
    }
    const fallback = document.createElementNS(svgNamespace, "svg");
    fallback.setAttribute("viewBox", "0 0 24 24");
    fallback.setAttribute("aria-hidden", "true");
    const outline = document.createElementNS(svgNamespace, "path");
    outline.setAttribute("d", fallbackIcons[organ]);
    fallback.append(outline);
    label.append(input, fallback, document.createTextNode(organ));

    const icon = new Image();
    icon.alt = "";
    icon.addEventListener("load", () => fallback.replaceWith(icon), { once: true });
    icon.src = `../../production/assets/organ-icons/${organIcons[organ]}.svg`;
    return label;
  }));

  const legendScale = document.querySelector(".legend-scale");
  const legendMiddle = document.querySelector("#legend-middle");
  const legendMax = document.querySelector("#legend-max");
  const descriptions = d3.select("#map-description").selectAll("p")
    .data(Object.entries(metrics))
    .join("p")
    .text(([, { description }]) => description);
  const cardList = d3.select("#comparison-cards");
  const savedStates = new Set();
  const maxCenterWaitlistByOrgan = new Map(displayedOrgans.map(organ => [
    organ, d3.max(regions.flatMap(region => region.centers), center => center.waitlist.get(organ)) ?? 0
  ]));
  let previewState;
  let values;

  const statePaths = geography.selectAll("path.state")
    .data(regions)
    .join("path")
    .attr("class", "state")
    .attr("d", region => region.path);

  geography.append("g").attr("aria-hidden", "true").selectAll("line")
    .data(regions.filter(region => region.anchor !== region.marker))
    .join("line")
    .attr("class", "center-leader")
    .attr("x1", region => region.anchor[0])
    .attr("y1", region => region.anchor[1])
    .attr("x2", region => region.marker[0])
    .attr("y2", region => region.marker[1]);

  const centerMarkers = geography.append("g").selectAll("g")
    .data(regions)
    .join("g")
    .attr("class", "center-count")
    .attr("transform", region => "translate(" + region.marker.join(",") + ")");
  centerMarkers.append("circle").attr("r", 14).attr("fill", "transparent");
  centerMarkers.append("circle").attr("r", 10.5).attr("class", "center-count-disc");
  centerMarkers.append("text").attr("text-anchor", "middle").attr("dy", "0.35em")
    .text(region => region.centers.length);

  connectStateControls(statePaths);
  connectStateControls(centerMarkers);

  function connectStateControls(controls) {
    controls.attr("role", "button").attr("tabindex", 0)
      .on("pointerenter", (event, region) => {
        if (event.pointerType === "touch") return;
        setPreview(region);
        showTooltip(values.get(region).description, event.clientX, event.clientY);
      })
      .on("pointermove", moveTooltip)
      .on("pointerleave pointercancel blur", clearPreview)
      .on("focus", (event, region) => {
        setPreview(region);
        focusTooltip(event, values.get(region).description);
      })
      .on("click", (_, region) => toggleState(region))
      .on("keydown", (event, region) => {
        if (event.key === "Escape") clearPreview();
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (!event.repeat) toggleState(region);
        }
      });
  }

  function setPreview(region) {
    if (previewState === region) return;
    previewState = region;
    updateComparisons(region);
  }

  function clearPreview() {
    setPreview(undefined);
    hideTooltip();
  }

  function toggleState(region) {
    if (savedStates.has(region)) {
      removeState(region);
      return;
    }
    savedStates.add(region);
    updateResidenceSidebar();
    updateComparisons(region);
  }

  function removeState(region, button) {
    const restoreFocus = document.activeElement === button;
    savedStates.delete(region);
    if (previewState === region) previewState = undefined;
    hideTooltip();
    updateComparisons();
    updateResidenceSidebar();
    if (restoreFocus) {
      const nextButton = cardList.node().querySelector(".close-state:not([hidden])");
      (nextButton ?? document.querySelector("#comparison-title")).focus();
    }
  }

  function updateComparisons(revealState) {
    for (const controls of [statePaths, centerMarkers]) {
      controls.classed("is-saved", region => savedStates.has(region))
        .classed("is-preview", region => region === previewState)
        .attr("aria-pressed", region => savedStates.has(region));
    }

    const visible = [...savedStates];
    if (previewState && !savedStates.has(previewState)) visible.push(previewState);
    cardList.property("hidden", visible.length === 0);
    const organ = organFilter.querySelector("input:checked").value;
    const maxCount = maxCenterWaitlistByOrgan.get(organ);
    const cards = cardList.selectAll(".state-card")
      .data(visible, region => region.name)
      .join(enter => {
        const article = enter.append("article").attr("class", "state-card")
          .attr("aria-label", region => region.name + " transplant centers");
        const header = article.append("header").attr("class", "state-card-header");
        header.append("h3").text(region => region.name);
        header.append("span").attr("class", "preview-label").text("Preview");
        header.append("button").attr("type", "button").attr("class", "close-state")
          .attr("aria-label", region => "Remove " + region.name + " from comparison")
          .text("×").on("click", (event, region) => removeState(region, event.currentTarget));
        article.each(function (region) { drawDetailMap(d3.select(this), region); });
        article.append("p").attr("class", "state-card-summary");
        return article;
      })
      .classed("is-preview", region => !savedStates.has(region));

    cards.select(".preview-label").property("hidden", region => savedStates.has(region));
    cards.select(".close-state").property("hidden", region => !savedStates.has(region));
    cards.select(".state-card-summary").text(region => centerCountLabel(region.centers.length) + " · " + organ);
    cards.each(function (region) {
      updateCenterDots(d3.select(this), organ, maxCount, savedStates.has(region));
    });
    cards.filter(region => region === revealState).node()?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function updateResidenceSidebar() {
    const organ = organFilter.querySelector("input:checked").value;
    renderResidenceSidebar(savedStates, countsByState, organ);
  }

  function updateMap() {
    const metric = metricFilter.querySelector("input:checked").value;
    const organ = organFilter.querySelector("input:checked").value;
    const combined = organ === allOrgans;
    const { label, palette: lightPalette, darkPalette, populationLabel,
      countLabel = combined ? " waitlist records" : " waitlisted" } = metrics[metric];
    const palette = document.documentElement.dataset.theme === "dark" ? darkPalette : lightPalette;
    const rateUnit = " per 100,000 " + (populationLabel ?? "residents");
    values = new Map(regions.map(region => {
      const name = region.name;
      const count = countsByState.get(name)?.get(organ)?.[metric];
      const population = populationByName.get(name);
      const rate = count !== undefined && population > 0 ? count * 100000 / population : undefined;
      const summary = rate === undefined
        ? "Data unavailable"
        : formatCount.format(count) + countLabel + " · " + formatRate.format(rate) + rateUnit;
      const heading = name + " · " + organ;
      const lines = [heading, label, summary, centerCountLabel(region.centers.length)];
      return [region, { rate, description: lines.join("\n") }];
    }));

    const rates = Array.from(values.values(), value => value.rate).filter(rate => rate > 0);
    const maxRate = d3.max(rates) ?? 0;
    const hasRange = maxRate > 0;
    // Use most of the palette for typical rates and compress only the upper tail.
    const cutoff = d3.quantile(rates, 0.9);
    const hasTail = cutoff < maxRate;
    const linearEnd = hasTail ? 0.8 : 1;
    const linear = d3.scaleLinear()
      .domain([0, hasTail ? cutoff : maxRate || 1])
      .range([0, linearEnd])
      .clamp(true);
    const tail = hasTail && d3.scaleLog()
      .domain([cutoff, maxRate])
      .range([linearEnd, 1])
      .clamp(true);
    const color = d3.piecewise(d3.interpolateRgb, palette);
    statePaths.attr("fill", region => {
      const rate = values.get(region).rate;
      if (rate === undefined) return "url(#unavailable)";
      return color(tail && rate > cutoff ? tail(rate) : linear(rate));
    });
    for (const controls of [statePaths, centerMarkers]) {
      controls.attr("aria-label", region => values.get(region).description.replaceAll("\n", ". "));
    }

    legendScale.style.background = hasRange
      ? "linear-gradient(90deg, " + palette.join(", ") + ")"
      : color(0);
    legendMiddle.textContent = hasRange ? formatRate.format(linear.invert(0.5)) : "";
    legendMax.textContent = hasRange ? formatRate.format(maxRate) : "";
    descriptions.classed("is-active", ([key]) => key === metric);
    hideTooltip();
    updateComparisons();
  }

  updateMap();
  document.addEventListener("mapthemechange", updateMap);
  metricFilter.addEventListener("change", updateMap);
  organFilter.addEventListener("change", () => {
    updateMap();
    updateResidenceSidebar();
  });
  metricFilter.disabled = false;
  organFilter.disabled = false;
}

function renderResidenceSidebar(savedStates, countsByState, organ) {
  const sidebar = d3.select("#residence-panel");
  const isEmpty = savedStates.size === 0;
  sidebar.select(".residence-placeholder").property("hidden", !isEmpty);
  sidebar.select(".residence-details").property("hidden", isEmpty);
  sidebar.select(".residence-organ").text(organ);
  const summaries = sidebar.select(".residence-states").selectAll(".residence-state")
    .data(savedStates, state => state.name)
    .join(enter => {
      const summary = enter.append("article").attr("class", "residence-state");
      summary.append("h3").text(state => state.name);
      summary.append("div").attr("class", "residence-bar").attr("aria-hidden", "true");
      summary.append("dl").attr("class", "residence-breakdown");
      const table = summary.append("table").attr("class", "residence-centers")
        .property("hidden", state => state.centers.length === 0)
        .attr("aria-label", state => state.name + " center residence");
      table.append("thead").append("tr").selectAll("th")
        .data(["Center", ...residenceCategories.map(category => category.label)])
        .join("th").attr("scope", "col").text(label => label);
      table.append("tbody");
      summary.append("p").attr("class", "residence-empty")
        .property("hidden", state => state.centers.length > 0)
        .text("No transplant centers");
      return summary;
    });

  summaries.each(function (state) {
    const counts = countsByState.get(state.name).get(organ);
    const known = sumCounts([counts.inState, counts.outOfState]);
    const summary = d3.select(this);
    summary.select(".residence-bar").property("hidden", !known)
      .style("--in-share", known ? (counts.inState / known * 100) + "%" : null);
    const rows = summary.select(".residence-breakdown").selectAll(".residence-row")
      .data(residenceCategories)
      .join(enter => {
        const row = enter.append("div").attr("class", category => "residence-row " + category.key);
        row.append("dt").text(category => category.label);
        const value = row.append("dd");
        value.append("strong");
        value.append("span").attr("class", "residence-share");
        return row;
      });

    rows.select("strong").text(({ key }) => counts[key] === undefined ? "Unavailable" : formatCount.format(counts[key]));
    rows.select(".residence-share")
      .text(({ key }) => known ? "(" + formatShare.format(counts[key] / known) + ")" : "(—)");
    updateCenterResidenceRows(summary.select("tbody"), state.centers, organ);
  });
}

function updateCenterResidenceRows(body, centers, organ) {
  const ranked = centers.map(center => {
    const counts = center.residence.get(organ);
    return { center, counts, known: sumCounts([counts?.inState, counts?.outOfState]) };
  }).sort((a, b) => (b.known ?? -1) - (a.known ?? -1) || d3.ascending(a.center.code, b.center.code));
  const rows = body.selectAll("tr").data(ranked, ({ center }) => center.code)
    .join(enter => {
      const row = enter.append("tr");
      row.append("th").attr("scope", "row")
        .append("span").attr("class", "center-residence-name")
        .attr("title", ({ center }) => center.code + " · " + center.name)
        .text(({ center }) => center.code.split("-", 1)[0] + " · " + center.name);
      return row;
    });

  rows.each(function ({ counts, known }) {
    const cells = d3.select(this).selectAll("td").data(residenceCategories)
      .join(enter => {
        const cell = enter.append("td");
        cell.append("strong").attr("class", "center-residence-count");
        cell.append("span").attr("class", "center-residence-share");
        return cell;
      });
    cells.attr("title", ({ key }) => counts?.[key] === undefined ? "Data unavailable" : null);
    cells.select(".center-residence-count")
      .text(({ key }) => counts?.[key] === undefined ? "N/A" : formatCount.format(counts[key]));
    cells.select(".center-residence-share").property("hidden", !known)
      .text(({ key }) => known ? formatShare.format(counts[key] / known) : "");
  });
}

function hideTooltip() {
  tooltip.hidden = true;
}

function showTooltip(description, x, y) {
  tooltip.textContent = description;
  tooltip.hidden = false;
  positionTooltip(x, y);
}

function moveTooltip(event) {
  if (!tooltip.hidden) positionTooltip(event.clientX, event.clientY);
}

function focusTooltip(event, description) {
  const bounds = event.currentTarget.getBoundingClientRect();
  showTooltip(description, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
}

function positionTooltip(x, y) {
  const gap = 12;
  const left = Math.min(x + gap, window.innerWidth - tooltip.offsetWidth - gap);
  const top = Math.min(y + gap, window.innerHeight - tooltip.offsetHeight - gap);
  tooltip.style.left = Math.max(gap, left) + "px";
  tooltip.style.top = Math.max(gap, top) + "px";
}

function centerCountLabel(count) {
  return formatCount.format(count) + (count === 1 ? " transplant center" : " transplant centers");
}

function drawDetailMap(card, region) {
  const width = 280;
  const height = 140;
  const centers = region.centers.filter(center => center.coordinates);
  const [longitude, latitude] = d3.geoCentroid(region.feature);
  const projection = d3.geoAzimuthalEqualArea().rotate([-longitude, -latitude])
    .fitExtent([[16, 14], [width - 16, height - 14]], {
      type: "GeometryCollection",
      geometries: [
        region.feature.geometry,
        { type: "MultiPoint", coordinates: centers.map(center => center.coordinates) }
      ]
    });
  const detail = card.append("svg").attr("class", "detail-map")
    .attr("viewBox", "0 0 " + width + " " + height)
    .attr("role", "group").attr("aria-label", region.name + " center locations");
  detail.append("path").attr("class", "detail-outline").attr("d", d3.geoPath(projection)(region.feature));
  detail.selectAll(".center-dot")
    .data(centers.map(center => ({ center, point: projection(center.coordinates) })), dot => dot.center.code)
    .join("circle").attr("class", "center-dot").attr("role", "img")
    .attr("cx", dot => dot.point[0]).attr("cy", dot => dot.point[1]);
}

function updateCenterDots(card, organ, maxCount, isSaved) {
  const countFor = dot => dot.center.waitlist.get(organ);
  const countLabel = organ === allOrgans ? " waitlist records" : " waitlisted";
  const describe = dot => {
    const count = countFor(dot);
    return dot.center.name + " · " + (count === undefined ? "Waitlist unavailable" : formatCount.format(count) + countLabel);
  };
  // Give each dot a minimum visible size and scale its additional area by waitlist count.
  const minRadius = 2.7;
  const maxRadius = 14;
  const addedArea = maxRadius ** 2 - minRadius ** 2;
  card.selectAll(".center-dot")
    .sort((a, b) => (countFor(b) ?? 0) - (countFor(a) ?? 0))
    .attr("r", dot => Math.sqrt(minRadius ** 2 + addedArea * (countFor(dot) ?? 0) / (maxCount || 1)))
    .classed("is-zero", dot => countFor(dot) === 0)
    .classed("is-unavailable", dot => countFor(dot) === undefined)
    .attr("tabindex", isSaved ? 0 : -1)
    .attr("aria-label", describe)
    .on("pointerenter", (event, dot) => {
      if (event.pointerType !== "touch") showTooltip(describe(dot), event.clientX, event.clientY);
    })
    .on("pointermove", moveTooltip)
    .on("focus", (event, dot) => focusTooltip(event, describe(dot)))
    .on("pointerleave pointercancel blur", hideTooltip)
    .on("keydown", event => {
      if (event.key === "Escape") hideTooltip();
    });
}
