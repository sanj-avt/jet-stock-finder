# JET Stock Finder (MERN)

Stock finder for Jindal Ecotex storage. Group 8 prototype for MG-UY 2024. **Synthetic data only.**

- **M**ongoDB: movements, buyer requests, settings. Stock on hand is calculated with an aggregation pipeline.
- **E**xpress + **N**ode: REST API in `server/`, which also serves the React build.
- **R**eact (Vite): `client/`, with an overview dashboard, stock search, buyer request scoring, movement logging with undo, an aged surplus list and settings.

### Ideas borrowed from existing inventory tools (v3)

| Feature | Where the idea comes from | What it does here |
|---|---|---|
| Racks with QR labels | Sortly (folders as locations, QR label printing) | A page per rack, and a printable label sheet. Scanning a label with a phone camera opens that rack. |
| Designs with variants | Zoho Inventory item groups | Each design shows a weight × colour grid of free pieces and the racks that hold them. |
| Holds (on hand, held, free) | Odoo / NetSuite reserved and available quantity | Sales holds pieces for a buyer from the match results. Held pieces are not offered or dispatched to anyone else; holds end on their own after 1 to 14 days, or are dispatched or released. |
| Move between racks | inFlow stock transfers | Logged as a linked OUT and IN. The stock keeps its original age, and moves are left out of the run and dispatch charts. |

The scoring rule is the same one used in the Google Sheet version (out of 10):

| | points |
|---|---|
| Same design | 4 |
| Same colour (or same colour family) | 3 (1) |
| Weight within 0.1 kg (within 0.25 kg) | 2 (1) |
| Enough pieces on hand | 1 |

A score of 9 to 10 means "offer now", 6 to 8 means "offer as an alternative", and anything below 6 is hidden. The manager can change all of these values in Settings.

## Run locally

```bash
npm install
cp .env.example .env               # add your MONGODB_URI
npm run build                      # builds the React client
npm start                          # http://localhost:3000
```

The first start on an empty database loads the 84 synthetic movements. Run `npm run seed` to reset to that data.

Without `MONGODB_URI`, the server starts its own built-in MongoDB (`mongodb-memory-server`) and loads the synthetic data. That is how the hosted prototype runs until an Atlas connection string is added; anything logged is lost when the server restarts.

## Tests

```bash
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/jet_test npm test
```

## Deploy (Render + MongoDB Atlas, both free)

1. In Atlas, create a free cluster and a database user, and allow access from anywhere (`0.0.0.0/0`). Copy the connection string.
2. In Render, choose New > Blueprint and pick this repo. `render.yaml` sets up the web service.
3. In Render, set the environment variables: `MONGODB_URI` to your connection string, and `ACCESS_CODE` to the team code (optional).
