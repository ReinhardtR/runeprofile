<p align="center">  
  <a href="https://runeprofile.com">  
      <p align="center">  
        <img src="https://raw.githubusercontent.com/ReinhardtR/runeprofile-plugin/19b9e71c0135a06566e88b6d8ad96c0b86883c03/src/main/resources/logo.png" width="128" height="128" alt="Logo" />  
		</p>  
	</a>  
	<h1 align="center">
    <b>RuneProfile</b>
  </h1>
  <a href="#"></a>  
	<p align="center">  
    A place to share your OSRS achievements.  
    <br />  
    <a href="https://runeprofile.com"><strong>runeprofile.com</strong></a> 
    <p align="center">
      <img src="https://img.shields.io/endpoint?url=https://api.runelite.net/pluginhub/shields/installs/plugin/runeprofile" >
      <img src="https://img.shields.io/endpoint?url=https://api.runelite.net/pluginhub/shields/rank/plugin/runeprofile">
	<a href="https://github.com/ReinhardtR/runeprofile-plugin"><img src="https://img.shields.io/badge/GitHub-Plugin%20Repo-blue"></a>
    </p>
	</p>
  <br />
</p>

RuneProfile aims to be the best place to share your Old School RuneScape achievements with others.

The official Hiscores only shows a subset of your achievements and can be tough to navigate.

RuneProfile tries to display all of your important achievements and in a familiar UI.

The plugin is needed to upload your account data to RuneProfile, which will be displayed on the RuneProfile.com website.

You can read more about how to use RuneProfile here: [runeprofile.com/info/guide](https://runeprofile.com/info/guide).

## Project Structure

This project is a monorepo managed using Turborepo.

- `apps/site`: The website, in Effect UI.
- `apps/api-next`: The API, in Effect.
- `apps/admin-next`: The admin app (`admin.runeprofile.com`), in Effect UI. `pnpm dev:admin` starts it with made-up players.
- `packages/runescape`: Shared package for RuneScape related data and utilities.
- `packages/database`: Database migrations and client.
- `apps/web`, `apps/api`, `apps/admin` and `packages/db`: What the ones above replace. `pnpm dev:old` starts the first two.
- `scripts/game-data`: Reads the OSRS cache and updates our game data and icons (collection log, combat achievements, quests, drop rates).

## Development

### Prerequisites

- [Node.js](https://nodejs.org/) (version specified in root package.json)
- [pnpm](https://pnpm.io/) (version specified in root package.json)

### Run it

```bash
pnpm install
pnpm dev
```

The site starts at `localhost:3002` with its own API and database, and with made-up players, a clan and a group. It prints where to find them. It doesn't touch production: only the item icons come from our CDN. When you stop it, the database is gone too.

`pnpm look /Example` takes pictures of a page as on a phone and on a desktop, and `pnpm trace /Example "click:button=Raids"` prints what a click caused.

### Game data and icons

RuneScape data definitions live in `packages/runescape`, and icons come from the game cache. Neither needs updating by hand.

The **Update Game Data** workflow checks daily whether the [OpenRS2 archive](https://archive.openrs2.org) has a new game cache. When it does, it regenerates the data definitions and icon sheets, renders every item icon to the CDN, and opens a PR with what changed. Icons are rendered with RuneLite's `cache` module, so no game client is involved.

New collection log pages are the one thing the cache can't fully describe — their `hiscore` and `aliases` fields have to be filled in by hand on the PR.

To run any of it yourself, see the `script:*` entries in `package.json`.
