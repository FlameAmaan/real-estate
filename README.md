# Fieldstone Real Estate

Fieldstone is a placeholder company for a real estate website. Visitors can search listings, view property details, and send an inquiry. The admin dashboard manages listings and receives inquiries.

## Run locally

Use Node.js 20 or newer. No dependency installation is needed.

```sh
npm start
```

Open [the website](http://127.0.0.1:3000) or [the admin dashboard](http://127.0.0.1:3000/admin). The local development password is `fieldstone-demo`.

Listings and inquiries persist in `data/store.json`, and uploaded photos are stored in `data/photos`. On first run, `listings.json` supplies the sample properties. Drafts are visible in the dashboard only. In the property editor, drop up to eight photos or choose them from your device. JPG, PNG, and WebP files up to 5 MB each are supported. The first photo appears on the listing card. The contact form saves messages to the dashboard inbox. Email delivery can be added once the company has an inbox address and mail provider.

## Configuration

Set `ADMIN_PASSWORD` to use a different administrator password, `PORT` to change the port, and `DATA_DIR` to point to a persistent storage directory. The default bind address is `127.0.0.1`; set `HOST` if the hosting environment requires a different bind address. For a public deployment, provide an administrator password, run one instance with persistent storage, and use HTTPS with `NODE_ENV=production`.

Brand and contact copy live in `public/index.html`. The sample listings use US dollars and square feet, with formatting in `public/app.js` and price bands in `public/index.html`.

## Sample photography

The built-in image generation tool created the assets in `public/assets` from these prompts.

- **hillside.jpg** — Photorealistic luxury real estate architectural editorial cover photo. Very wide landscape, cinematic dusk at a spectacular modern California hillside home, clean rectilinear architecture with dark cedar and pale concrete, floor-to-ceiling windows glowing warm amber, low stone garden walls and olive trees, warm dry coastal landscape. The house occupies the right two-thirds and foreground; left third is moody darker hillside and foliage, soft slate blue evening sky. Shot from across driveway, 28mm, believable materials, lightly grainy premium photography, no people, no typography, no logo. Edge-to-edge landscape photo.
- **olive-house.jpg, laurel-residence.jpg, coast-house.jpg** — A single contact sheet with EXACTLY three equal-width real-estate editorial photographs in a single horizontal row, with no margins, borders, gutters, grids, captions or visible typography. Aspect ratio 3:1, for slicing at exact thirds into three independent square thumbnails. Left third: front approach to a contemporary warm timber and pale stone luxury hillside home in a grove of olive trees, sunlit green landscaping. Middle third: sophisticated airy mid-century modern living room, floor-to-ceiling tall windows overlooking mature trees, cream sofa and wood paneling. Right third: white coastal modernist two-story house with flat roof and balconies, grasses and open blue sky, soft warm daylight. High-end realistic photography, naturally colored and subtly filmic, each photo fully self-contained in its third.
