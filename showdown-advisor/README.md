# Rigdex Move Advisor

In Chrome or Edge, open the extensions manager, enable Developer mode, select **Load unpacked**, and choose this folder. Refresh Pokémon Showdown and open a Gen 9 National Dex singles battle. At team preview, **Suggested lead** weighs your moves, Speed, and opening utility against the shown roster and estimates likely opposing moves from the format's usage data. **Suggested move** appears when your move buttons are visible. You select the lead and submit each move.

Expand **Battle calculator** for outgoing and incoming damage as percentages of maximum HP. Select an opponent scenario to compare items, abilities, natures and EVs. The default scenario is the highest-scoring current estimate. The team preview lists likely items for each visible opponent. Seen moves are labeled separately from statistical predictions.

When a player battle opens, Rigdex also opens a **Rigdex Battle Calculator** browser tab in the background. Open it alongside Showdown to see live advice and select an opponent scenario. It stays open with the last damage report when you leave the battle. The same Showdown browser tab reuses its calculator for subsequent battles.

Move advice weighs the current matchup, useful status moves, entry hazards, recovery, pivots, and visible bench Pokémon that resist the active Pokémon's types. The switch-in list is a matchup estimate. It uses the opponent's visible roster and does not assign a predicted switch probability.

The bundled source is [Smogon's October 2026 National Dex 1760 archive](https://www.smogon.com/stats/2026-10/chaos/gen9nationaldex-1760.json). Open **Extension options** to add a generation-tagged Smogon chaos URL or local file. Battle rooms use the data for their exact format and the damage engine for their generation. Each matching source has equal weight for each species it contains. In doubles the calculator follows the active move slot and lets you select an opposing target. It estimates that matchup using the doubles damage field. Partner effects, ally damage, redirection and joint move planning are outside this model. Damage-based scenario updates currently apply to singles. Custom battle mechanics depend on support in the bundled engine.

Scenario priors multiply separate item, ability and spread frequencies. The calculator tests the five most frequent items, three abilities and eight spreads per species, subject to known reveals. These combinations are hypotheses. They can include sets nobody played. Frequencies below 0.5% within a species are omitted during import. Opponent scouting includes every species with weighted observations.

### Generate a team

Select an archive in **Extension options → Team generator**. The 1% species usage cutoff applies here. The builder fills six slots using partner frequencies, complementary types, roles and usage. For Gen 9 National Dex it also weights the council's S through A+ species from the [SV viability rankings](https://www.smogon.com/forums/threads/sv-national-dex-viability-rankings.3791793/). To incorporate another discussion, supply its URL and the species you want to favor. These are manual annotations. Each pick includes its rationale. Copy the export into Showdown's teambuilder and validate it for the intended format. Marginal set frequencies cannot establish that four moves, an ability and an item were used together. Older imported archives without species usage need to be reimported for team generation.

### Inspect replay records

Extension options includes three public Gen 9 National Dex games from the [NDPL VII index](https://www.smogon.com/forums/threads/ndpl-vii-replays-and-usage-stats.3788032/). Import more public replay JSON files using [Showdown's replay API](https://github.com/smogon/pokemon-showdown-client/blob/master/WEB-API.md). Select tournament or rated public records, or enter a participant name for a personal record. Tournament attribution for imports is user-supplied. Rated imports require the battle log's rated marker.

Wins, losses and sample sizes count team appearances for individual species, pairs, sorted preview lineups or moves used by a side. A mirror can contribute both a win and a loss. A preview lineup preserves concealed forms as displayed. Move records describe the eventual game result for sides that used the move. The battle calculator separately displays observed HP changes and estimated damage for available moves.

For an ordinary direct hit observed after a decision, the calculator compares HP loss with simulated damage rolls, allowing for rounding of public HP. Compatible scenarios retain their weight. Incompatible scenarios are downweighted only when another scenario fits. Battle evidence is held in memory per room. Critical hits, KOs, residual damage, multi-hit sequences and ambiguous state changes can be skipped. Percentages depend on the selected scenario and modeled field state. Unmodeled effects, altered stats and switches can change the outcome. The advisor scores the current move choices without searching future turns.

Run the offline regression checks with `node --test tests/advisor.cjs` from the repository root.

The local [Smogon damage engine](https://github.com/smogon/damage-calc) is bundled from npm package `@smogon/calc` version 0.12.0. Its license is in `vendor/LICENSE.txt`.
