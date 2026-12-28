# LiftSpot

LiftSpot is a map of elevators across Long Island, Queens, and Brooklyn. It has 710 buildings you can search, filter, review, and help fill in, and it's live at [selinmutlu06.github.io/LiftSpot](https://selinmutlu06.github.io/LiftSpot/).

<img src="docs/images/elevator.gif" alt="Pressing the elevator button" width="320" />

## Why I made this

My younger brother has been obsessed with elevators for over a decade. He spends hours every day finding new buildings and riding every elevator he can, and he notices the things most people walk right past, like who made the cab, how fast it moves, and what the doors sound like when they close. He reviews them on [@elevatorzboy20](https://www.youtube.com/@elevatorzboy20) with more care than most critics I've read.

When I went looking for something that would help him figure out where to go next, I couldn't find anything. There was no map of buildings worth visiting, no way to filter by type or height, and nowhere to leave a review that other people could actually use, so I started building one for him, and it kept growing from there.

## What you can do with it

Every building is pinned on the map, and clicking a pin opens a drawer with the building's details, its reviews, and what's known about filming it. Search works the way you'd ask a friend. You can type a building's name, a town, or something like "tall residential in Long Island City" or "hospitals in Brooklyn," and the map zooms in on whatever matches. If you type a place instead, like a zip code or a beach, it shows you everything within a few miles of it. You can also filter by building type and number of stories, or turn on near-me mode to sort everything by distance.

The feature my brother uses most is the amber pins. LiftSpot checks YouTube and Reddit for footage of each building's elevators, and buildings nobody has filmed yet show up in amber, so you can see at a glance where you'd be the first. Gray pins are the buildings I'm still working through, and until I've looked at them myself, the map doesn't say either way. There's also a [hunt list](https://selinmutlu06.github.io/LiftSpot/hunt.html) that groups those buildings by town or sorts them by distance, with a checklist you can print and take with you.

Ratings only come from real reviews, so a building nobody has reviewed just says "No reviews yet," and the average is worked out by the database itself, so nobody can nudge a score from their browser. If you ride an elevator, you can report how many there are along with the brand and drive type, and if you film one, you can submit the YouTube link. Both go into a review queue before they show up on the map. You can also keep private notes on any building, and those stay on your own device.

If you'd rather talk than type, the "Ask aloud" button opens a voice assistant you can ask about buildings in the catalog. It answers from the same data as the map and follows the same rules about what it knows and what it doesn't.

<img src="docs/images/app-main.png" alt="LiftSpot main view with filters, the building list, and a map of Long Island, Queens, and Brooklyn with amber be-the-first pins" width="100%" />

<img src="docs/images/app-drawer-mobile.png" alt="LiftSpot building drawer on desktop next to the map-first mobile layout" width="100%" />

## Designing it to be calm

A lot of people who love elevators the way my brother does are autistic, and a map covered in pins, numbers, and badges can be a lot to take in. LiftSpot opens in a calm mode with a muted palette inspired by modern elevator cabs and very little motion. The map stays flat with plain pins, and each building card only shows its name, type, town, and floor count. The full detail toggle is for when you want everything. The map tilts into 3D with real building heights, pins grow with how tall the building is, names and floor counts appear next to them as you zoom in, and the cards add the street address, elevator count, and what the footage check found. Opening a building plays the elevator doors too.

Every state of the interface passes automated accessibility checks with axe, and animations turn off for anyone who has reduced motion set on their device. Dialogs trap focus properly, tap targets are big enough to hit on a phone, and on small screens the map comes first, with the building list in a sheet you can drag up. The voice assistant was set up with the same audience in mind, so it waits patiently for you to finish talking and answers in plain, literal language.

## How it fits together

The whole app runs in the browser and talks to a few services directly. The only server code is one small function that keeps the voice assistant's API key private.

```mermaid
---
config:
  fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif"
  themeVariables:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif"
---
flowchart LR
    B["Your browser<br/>HTML, CSS, JS modules"]
    DB[("Supabase<br/>Postgres + row-level security")]
    T["CartoDB map tiles"]
    N["Nominatim<br/>place search"]
    F["Supabase Edge Function<br/>mints a voice token"]
    E["ElevenLabs<br/>voice assistant"]

    B -- "buildings, reviews, reports" --> DB
    B -- "map tiles" --> T
    B -- "where is Mineola?" --> N
    B -- "asks for a short-lived token" --> F
    F -- "secret API key stays here" --> E
    B <-- "live voice over WebRTC" --> E
```

### Why I picked each piece

| Layer | What I used | Why | What it costs me |
|-------|-------------|-----|------------------|
| Frontend | Plain HTML, CSS, and JavaScript modules | No framework or build step, so anyone can clone it and run it with one command | No components or type checking, which gets harder to manage as the app grows |
| Map | MapLibre GL with CartoDB tiles | Open source, fast with hundreds of pins, and pins render on the map canvas so they never drift | Styling pins as map layers is more work than placing HTML elements |
| Database | Supabase (Postgres) | A real database with row-level security, so the browser can talk to it without a backend of my own | The security rules have to be right, because nothing else stands between visitors and the data |
| Search | Nominatim (OpenStreetMap) | Free geocoding from the same open data I verify buildings against | It allows about one request per second, so search caches results and rate-limits itself |
| Voice | ElevenLabs + a Supabase Edge Function | Lets people ask about buildings out loud, which matters for accessibility | Needs the one piece of server code in the project, to keep the API key private |
| Data pipeline | Python scripts that write SQL migrations | Every change to the catalog is a numbered file I can read, review, and trace back to evidence | Running the pipeline is a manual step |
| Cleanup | [liftspot-data-tool](https://github.com/selinmutlu06/liftspot-data-tool) (C++) | Validates every row, finds each building's nearest neighbor with haversine distance, and clusters nearby buildings with union-find | A second repo to keep in sync |

### The data model

```mermaid
---
config:
  fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif"
  themeVariables:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif"
---
erDiagram
    buildings ||--o{ reviews : "rated in"
    buildings ||--o{ submissions : "filmed in"
    buildings ||--o{ elevator_reports : "described in"

    buildings {
        bigint id
        text name
        text type
        text town
        text region "Long Island, Queens, or Brooklyn"
        float lat
        float lng
        int stories "null when no source has it"
        int elevators "null until a rider reports it"
        bool verified
        bool stories_verified
        int yt_videos
        date yt_checked
    }
    reviews {
        bigint building_id
        int stars
        text body
    }
    submissions {
        bigint building_id
        text url
        text status "pending until reviewed"
    }
    elevator_reports {
        bigint building_id
        int elevators
        text brand
        text kind "hydraulic or traction"
        text status "pending until reviewed"
    }
```

## Keeping the data trustworthy

The catalog started out as seeded data, which meant invented floor counts, guessed elevator counts, and a fake rating on every building. Most of the work on this project since then has gone into fixing that, with one rule behind every decision, which is that the app should never show a guess as if it were a fact.

Here's the path every building takes before it shows up on the map.

```mermaid
---
config:
  fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif"
  themeVariables:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif"
---
flowchart TD
    A["Candidate building"] --> V{"Does an independent source<br/>name it near its pin?"}
    S["OpenStreetMap · Wikidata<br/>US Census · Foursquare"] -.-> V
    V -- "yes" --> K["Verified, kept on the map"]
    V -- "no" --> X["Removed"]
    K --> Y{"Any YouTube or Reddit<br/>footage of its elevators?"}
    Y -- "clear match" --> C["Filmed"]
    Y -- "nothing found" --> P["Amber pin<br/>none found as of a date"]
    Y -- "ambiguous" --> H["Gray pin until<br/>I review it by hand"]
    H --> C
    H --> P
    C --> M["Written to a numbered<br/>SQL migration"]
    P --> M
```

Every building on the map today has been confirmed to exist. I made that check strict on purpose, because a made-up "Elmont Medical Center" has a real-looking address and an optometrist next door, and a looser check would have let it through. The Queens and Brooklyn buildings were imported straight from OpenStreetMap, so they were confirmed from the start, and their neighborhoods come from NYC Planning's official boundaries, so a tower in Downtown Brooklyn doesn't end up labeled Gowanus. I checked every Long Island town against the US Census too, and when the same building turned up twice under different names, like Coney Island Hospital and South Brooklyn Health (the same hospital after it was renamed), I merged them into a single pin.

Floor counts only show as fact when OpenStreetMap backs them up and nothing contradicts it. In Queens and Brooklyn I also checked every count against the city's own tax-lot records (MapPLUTO), and the taller buildings against Wikipedia and Wikidata, and anywhere the sources disagree, the number is marked as an estimate. That check caught some big misses, like The Greenpoint, which OpenStreetMap had at 4 floors when the city and Wikidata both say 39, because the map had tagged the low base of the building instead of the tower. There's no public source for how many elevators a building has, so I deleted every guessed count, and that number now only comes from riders who've been there. When a footage match was ambiguous, I reviewed it myself, which came out to 372 candidates across 96 buildings on Long Island. Queens and Brooklyn are the next batch, with 674 candidates waiting, and I'm going through them the same way, one video at a time.

That strictness caught real mistakes along the way. All five videos the app had matched to Huntington Public Library turned out to be of South Huntington Public Library, so I added a check that treats a direction word before a name as a different building.

### How rider contributions get in

Nothing a visitor submits goes straight onto the map. It waits for me first.

```mermaid
---
config:
  fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif"
  themeVariables:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif"
---
sequenceDiagram
    participant R as Rider
    participant App as LiftSpot
    participant DB as Supabase
    participant GH as GitHub Action
    participant Me as Me

    R->>App: Submits a video link or elevator report
    App->>DB: Saves it as pending
    GH->>DB: Checks the queue every day
    GH->>Me: Opens an issue when something is waiting
    Me->>DB: Approves or rejects through a migration
    DB->>App: Approved data shows up on the map
```

## What I'd change next

Right now the app loads every building at once, which is fine at 710 but won't be at ten times that, so the next step is only fetching buildings inside the part of the map you're looking at. The other thing on my list is finishing that Queens and Brooklyn review. Every gray pin turns amber or green once I've gone through it, and the hunt list grows right along with it.

## Running it locally

```bash
git clone https://github.com/selinmutlu06/liftspot.git
cd liftspot
python3 -m http.server 8000
```

Then open http://localhost:8000. The database allows public reads, so the map loads right away. The voice assistant gets its token from the `voice-token` Supabase Edge Function (in `supabase/functions/`), which keeps the ElevenLabs key in Supabase's secrets, and `.env.example` shows which secrets it needs.

## License

MIT

<sub>Made for one very specific critic. You can find him on [YouTube](https://www.youtube.com/@elevatorzboy20) and [Instagram](https://www.instagram.com/elevatorzboy20).</sub>
