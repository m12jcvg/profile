# Profile page

Julio's CV as a small voxel world: drive through the places I've worked (`index.html`) or visit the "Off the clock" island (`about.html`). Everything is generated in code with three.js; there are no models or images.

- `site/jobs.js`: all the content (jobs, side work, about zones)
- `site/world.js`: the voxel scene generators
- `site/main.js` / `site/about.js`: the two pages

## Run locally

    docker build -t profile . && docker run --rm -p 8000:80 profile

Then open http://localhost:8000 (`/about` needs nginx; a plain `python3 -m http.server` in `site/` only serves `/about.html`).

## Deploy

Kamal builds a small nginx image and ships it to the same server as before:

    kamal deploy

Add `?season=winter` or `?season=summer` to the URL to force the snow.
