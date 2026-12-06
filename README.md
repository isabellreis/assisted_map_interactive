# Assisted Lab — Global Overview Map

An interactive prototype for [assistedlab.ch](https://assistedlab.ch) showing two things in one view: the current legal landscape of assisted dying and euthanasia worldwide, and the geographic distribution of the Assisted Lab archive. Built to be handed off to the Kirby CMS dev team for embedding.

---

## How to use the map

### The three modes (right panel → Show)

**Legislation**
Default view. Each country or state is coloured by its current legal status. The colour reflects the *most permissive category documented* — a country may have legislation across several domains. Where multiple domains are legal but another documented domain is illegal or unclear, the region is striped with the colours of the legal domains. The info panel shows the full picture.

| Colour | Meaning |
|---|---|
| Green `#41ffbb` | Euthanasia permitted |
| Cyan `#2dd7fc` | Assisted suicide permitted |
| Pink `#ff85e4` | Refusal of treatment documented |
| Orange `#ff8b03` | Unclear / actively debated |
| Dark `#363636` | Illegal |
| Light grey | No data |

Hover a region to see its name. Hover a legend item to highlight that category on the map.

**Proposals**
Highlights countries with active legislative proposals (yellow). Click to open the legal history.

**Archive**
Switches to a country-level heatmap. Shade intensity shows how many Assisted Lab archive entries originate from each country. Click a country to see the count and filter the archive grid below.

### Clicking a country

In Legislation/Proposals mode, clicking opens an info panel showing:
- The jurisdiction name and top-level category
- Legal history grouped by domain (Euthanasia / Assisted Suicide / Refusal of Treatment), each with laws, court rulings, and proposals in chronological order
- A status badge per domain based on the most recent non-proposal entry

In Archive mode, clicking filters the archive grid to that country's entries.

---

## Archive entries

Select a country in Archive mode to filter the entries by origin. Click an
entry card to open its page on [assistedlab.ch](https://assistedlab.ch).
