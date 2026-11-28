# National Dex Move Advisor

In Chrome or Edge, open the extensions manager, enable Developer mode, select **Load unpacked**, and choose this folder. Refresh Pokémon Showdown and open a Gen 9 National Dex singles battle. The recommendation appears when your move buttons are visible. All moves are submitted by the player.

Expand **Battle calculator** for outgoing and incoming damage as percentages of maximum HP. Select an opponent scenario to compare items, abilities, natures and EVs. The default scenario is the highest-scoring current estimate. The team preview lists likely items for each visible opponent. Seen moves are labeled separately from statistical predictions.

The bundled source is [Smogon's October 2026 National Dex 1760 archive](https://www.smogon.com/stats/2026-10/chaos/gen9nationaldex-1760.json). Open **Extension options** to add another National Dex chaos URL or a local JSON file and to remove imports. Each source has equal weight for each species it contains. Scenario priors multiply separate item, ability and spread frequencies. The calculator tests the five most frequent items, three abilities and eight spreads per species, subject to known reveals. These combinations are hypotheses. They can include sets nobody played. Frequencies below 0.5% are omitted during import.

For an ordinary direct hit observed after a decision, the calculator compares HP loss with simulated damage rolls, allowing for rounding of public HP. Compatible scenarios retain their weight. Incompatible scenarios are downweighted only when another scenario fits. Battle evidence is held in memory per room. Critical hits, KOs, residual damage, multi-hit sequences and ambiguous state changes can be skipped. Percentages depend on the selected scenario and modeled field state. Unmodeled effects, altered stats and switches can change the outcome. The advisor scores the current move choices without searching future turns.

The local [Smogon damage engine](https://github.com/smogon/damage-calc) is bundled from npm package `@smogon/calc` version 0.12.0. Its license is in `vendor/LICENSE.txt`.
