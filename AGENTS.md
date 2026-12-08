# Visual Final · Transplant waitlist visualization

**Progress snapshot:** December 7, 2026

**Code baseline:** Local `main` and the locally recorded `origin/main` at `b7c4c5e` (`Added updated fixees`). The updates below are in the working tree.

## Project overview

Visual Final is our CS 177 data visualization project on U.S. organ transplant waitlists. We’re using interactive maps to explore where waitlisted candidates live, where transplant centers are located, and how center waitlists vary by organ and patient residence. The project uses HTML, CSS, D3 v7, TopoJSON, and CSV files stored in the repository.

## Current Prompted Design:
Plan A (Overall static map with state tabbing):
The overall view will consist of a US map of states with a dynamic side bar menu (this menu originally isn’t shown. The map takes the whole screen. 
The main map will have two toggle options for color representation. One will color code by current waitlist per population and another will color code based on waitlist of people from out of state per population (radio button tab at top of map window)
There will be an option to switch between specifying all organs or one specific one (shown as radio button on left side on map window)
This map will be static and shifted to the left, leaving room for a box in the bottom right corner (this will be where a close up view of a state will be shown if the user clicks on a given state). If the user selects another state, the map shifts up and the previous state and the new state is displayed in comparison. These states have little x tabs and can be removed from this tab. If there is only one selected state it will appear to the right of the map in the corner. If there are more than one, the map will shift up and several tab slots (like 3 or 4) will show up below the map as a series of small windows. 
Representation of centers:
All centers will be represented as dots in the middle of the map (in the case of tiny states that dot will be offset and connected via a line). In the dot will be the number of centers in the state
If the user clicks on the state, the zoomed-in tabs of the state will show dots for each center in the state. Those dots will be sized relative to the number of people on their waitlist they have (aka their burden)
The side menu:
If the user clicks on a state, the side menu will pop up showing statistics on that state (or several states if several states are clicked)
There will be two menus in this window selected by a radio button at the top of the side menu (options: number of patients from in state vs out of state in selected states (as correlated with the tabed states from representation of centers) and the other option will be organ sources which will display historical trends (of last 5 years) of organ donation in each selected state
based on organ type.

### Production map

The [production map](production/index.html) shows waitlist rates per 100,000 residents using July 2025 population estimates. **Total waitlist** and **Out-of-state waitlist** group listings by transplant center state. **Residents listed out of state** groups cross-state listings by the candidate’s home state. Select states to compare transplant centers and view their patient residence breakdowns.

### Working tree updates since `b7c4c5e`

- **Organ selector.** Restored **All** as the default. It sums listings from Kidney, Liver, Heart, and Lung across the map, comparison cards, and sidebar. The rounded radio buttons have larger labels and icons. The standalone Health Icons SVGs live in [production/assets/organ-icons/](production/assets/organ-icons/). Each button shows a simplified outline while its SVG loads or if the image is unavailable.
- **Map legend and notes.** The color key, missing-data marker, metric explanation, and population source fit side by side below the map. The footer reserves room for the longest metric description so switching modes keeps the map the same size without a footer scrollbar.
- **Patient residence sidebar.** The panel stays visible and shows a **No states selected** prompt until a state is selected. Each center row shows its code followed by its name. Long names remain on one line with an ellipsis, and hovering reveals the full code and name.
- **Compare states.** The bottom panel has more room for each card’s title, map, and summary. Cards scroll horizontally, and shorter windows use smaller detail maps and tighter spacing so the full card fits vertically.
- **README notes.** The TODO list now calls for removing fused organ categories and describes center ordering without the earlier bar chart proposal.

### Model A prototype

[Model A](sandbox/Model%20A/index.html) groups waitlists by the state where the transplant center is located. The map switches between total and out-of-state waitlist rates for the selected organ. It divides each count by the center state's July 2025 population and displays the result per 100,000 residents.

Users can preview a state and save up to four states for comparison. Comparison cards show local transplant centers, with marker sizes based on each center’s waitlist count for the selected organ. The patient residence panel shows in-state, out-of-state, and unassigned counts for the selected states and their centers. Residence percentages use candidates with known residence.

### Model B prototype

[Model B](sandbox/Model%20B/index.html) builds on Model A and adds **Residents listed out of state**. This mode groups waitlist records by the candidate’s home state and shows listings at centers in other states per 100,000 home-state residents. It follows the organ filter and uses the July 2025 population estimates. A candidate listed at multiple centers may appear in multiple records.

Model B’s fourth map mode, **Donor state of residence**, shows cumulative donor counts per 100,000 home-state residents using the July 2025 population estimates. State tooltips include the raw donor count. The donor export combines all organs, so the organ filter is disabled in this mode. The map’s geography is the donor’s home state.

### Model C prototype

[Model C](sandbox/Model%20C/index.html) is based on the production map and shares its geography, population data, and organ icons. It keeps the production layout, organ filters, comparison cards, and residence sidebar. The header’s **Dark mode** switch starts from the browser’s system preference and remembers a manual choice on that browser. Both themes style the map, legends, controls, tooltips, comparison cards, and residence panel. In dark mode, brighter map colors show higher rates.

### Data and earlier work

| Data or prototype | How it is used |
| --- | --- |
| Candidate-residence waitlist counts by organ | Supported the earlier candidate-residence version of the production map. |
| Waitlist totals by transplant center and breakdowns by candidate residence | Drive the production map’s rates, comparison cards, and sidebar, and support Model A and Model B. |
| Transplant center coordinates | Place center markers on the detail maps. The CSV also records coordinate methods and sources. |
| July 2025 population estimates | Provide the denominator for production and prototype state rates. |
| Donor mechanism of death by donor state of residence | The All Mechanisms column provides cumulative counts for Model B’s donor-residence map. |
| Waiting times, waitlist removals, and donor mechanism of death by donation service area | CSV exports are collected in [data_collection/](data_collection/) and available for future views. |
| [MapLab](sandbox/MapLab/openMe.html) | Earlier D3 county drought map kept in the sandbox as a reference. |

The December 3 commits added the production map, refined its controls and layout, and then added transplant center locations and the separate Model A prototype.

## Open work

- See the **TODO Change Notes** list in the [README](README).
- Keep the center-state and home-state geographies clear in map labels and tooltips.
- Decide whether the waiting-time, removal, or donor exports will support any additional views in the final project.

## Run locally

With Python 3 installed, start a local server from the repository root so the maps can load their shared CSV files.

```sh
python -m http.server 8000
```

- [Open the production map](http://localhost:8000/production/)
- [Open Model A](http://localhost:8000/sandbox/Model%20A/)
- [Open Model B](http://localhost:8000/sandbox/Model%20B/)
- [Open Model C](http://localhost:8000/sandbox/Model%20C/)
