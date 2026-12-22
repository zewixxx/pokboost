/** Mains écrites pour les tests d'après les formats des rooms. Joueurs et montants inventés. */

export const WINAMAX_PKO = `Winamax Poker - Tournament "SOIREE PKO" buyIn: 4.50€ + 0.50€ level: 11 - HandId: #111222333444-37-1776448350 - Holdem no limit (25/100/200) - 2026/04/17 10:12:30 UTC
Table: 'SOIREE PKO(548967895)#0037' 6-max (real money) Seat #3 is the button
Seat 1: Alice (10000, 2.25€ bounty)
Seat 2: Bob le grand (9000, 4.50€ bounty)
Seat 3: Heros (8000, 2.25€ bounty)
Seat 4: Dan (6000, 2.25€ bounty)
Seat 5: Eve (7000, 2.25€ bounty)
*** ANTE/BLINDS ***
Alice posts ante 25
Bob le grand posts ante 25
Heros posts ante 25
Dan posts ante 25
Eve posts ante 25
Dan posts small blind 100
Eve posts big blind 200
Dealt to Heros [Ah Kd]
*** PRE-FLOP ***
Alice folds
Bob le grand raises 200 to 400
Heros raises 800 to 1200
Dan folds
Eve folds
Bob le grand calls 800
*** FLOP *** [Kc 7d 2s]
Bob le grand checks
Heros bets 1300
Bob le grand raises 6475 to 7775 and is all-in
Heros calls 5475 and is all-in
*** TURN *** [Kc 7d 2s][9h]
*** RIVER *** [Kc 7d 2s 9h][3c]
*** SHOW DOWN ***
Bob le grand shows [Qd Kh] (One pair : Kings)
Heros shows [Ah Kd] (One pair : Kings)
Heros collected 16375 from pot
*** SUMMARY ***
Total pot 16375 | No rake
Board: [Kc 7d 2s 9h 3c]
Seat 2: Bob le grand showed [Qd Kh] and lost with One pair : Kings
Seat 3: Heros (button) showed [Ah Kd] and won 16375 with One pair : Kings
`;

export const WINAMAX_CASH = `Winamax Poker - Go Fast "Colorado" - HandId: #9434802-28434-1490719852 - Holdem no limit (0.05€/0.10€) - 2026/03/28 16:50:52 UTC
Table: 'Colorado' 6-max (real money) Seat #4 is the button
Seat 1: Zoe (10€)
Seat 2: Heros (12.35€)
Seat 4: Max (8.20€)
*** ANTE/BLINDS ***
Zoe posts small blind 0.05€
Heros posts big blind 0.10€
Dealt to Heros [9s 9d]
*** PRE-FLOP ***
Max raises 0.15€ to 0.25€
Zoe folds
Heros calls 0.15€
*** FLOP *** [9h 4c 2d]
Heros checks
Max bets 0.35€
Heros raises 0.75€ to 1.10€
Max folds
Heros collected 1.96€ from pot
*** SUMMARY ***
Total pot 1.96€ | Rake 0.04€
Board: [9h 4c 2d]
Seat 2: Heros (big blind) won 1.96€
`;

export const WINAMAX_SUMMARY = `Winamax Poker - Tournament summary : SOIREE PKO(548967895)
Player : Heros
Buy-In : 2.25€ + 2.25€ + 0.50€
Registered players : 1265
Mode : tt
Type : knockout
Speed : turbo
Prizepool : 5692.50€
Tournament started 2026/04/17 10:00:00 UTC
You played 2h 10min 4s
You finished in 93rd place
You won 8.12€ + Bounty 4.50€
`;

export const WINAMAX_EXPRESSO = `Winamax Poker - Tournament "Expresso" buyIn: 1.86€ + 0.14€ level: 2 - HandId: #999888777-12-1776262121 - Holdem no limit (15/30) - 2026/04/15 14:08:41 UTC
Table: 'Expresso(777123456)#0' 3-max (real money) Seat #1 is the button
Seat 1: Vic (900)
Seat 2: Heros (600)
*** ANTE/BLINDS ***
Vic posts small blind 15
Heros posts big blind 30
Dealt to Heros [6h Tc]
*** PRE-FLOP ***
Vic raises 30 to 60
Heros calls 30
*** FLOP *** [5d Jc 2d]
Heros checks
Vic checks
*** TURN *** [5d Jc 2d][Js]
Heros bets 60
Vic folds
Heros collected 180 from pot
*** SUMMARY ***
Total pot 180 | No rake
Board: [5d Jc 2d Js]
Seat 2: Heros (big blind) won 180
`;

export const WINAMAX_OMAHA = `Winamax Poker - CashGame - HandId: #123-4-5 - Omaha pot limit (0.05€/0.10€) - 2026/03/28 16:50:52 UTC
Table: 'Nice' 6-max (real money) Seat #4 is the button
Seat 1: Zoe (10€)
`;

export const STARS_KO = `PokerStars Hand #234567890123: Tournament #3456789012, €2.25+€2.25+€0.50 EUR Hold'em No Limit - Level IX (300/600) - 2026/04/13 21:03:34 CET [2026/04/13 15:03:34 ET]
Table '3456789012 7' 9-max Seat #6 is the button
Seat 1: Ana (36806 in chips, €2.25 bounty)
Seat 2: Heros (12000 in chips, €2.25 bounty)
Seat 4: Leo (15000 in chips, €4.50 bounty) is sitting out
Seat 6: Mia (9000 in chips, €2.25 bounty)
Seat 7: Tom (21000 in chips, €2.25 bounty)
Seat 9: Ugo (18000 in chips, €2.25 bounty)
Ana: posts the ante 60
Heros: posts the ante 60
Leo: posts the ante 60
Mia: posts the ante 60
Tom: posts the ante 60
Ugo: posts the ante 60
Tom: posts small blind 300
Ugo: posts big blind 600
*** HOLE CARDS ***
Dealt to Heros [Qs Qc]
Ana: raises 600 to 1200
Heros: raises 1800 to 3000
Leo: folds
Mia: calls 3000
Tom: folds
Ugo: folds
Ana: calls 1800
*** FLOP *** [Qh 8s 3d]
Ana: checks
Heros: bets 4000
Mia: calls 4000
Ana: folds
*** TURN *** [Qh 8s 3d] [8d]
Heros: bets 4940 and is all-in
Mia: calls 1940 and is all-in
Uncalled bet (3000) returned to Heros
*** RIVER *** [Qh 8s 3d 8d] [2c]
*** SHOW DOWN ***
Heros: shows [Qs Qc] (a full house, Queens full of Eights)
Mia: mucks hand
Heros collected 22140 from pot
Heros wins the €2.25 bounty for eliminating Mia
Mia finished the tournament in 45th place
*** SUMMARY ***
Total pot 22140 | Rake 0
Board [Qh 8s 3d 8d 2c]
Seat 1: Ana folded on the Flop
Seat 2: Heros showed [Qs Qc] and won (22140) with a full house, Queens full of Eights
Seat 4: Leo folded before Flop (didn't bet)
Seat 6: Mia (button) mucked [Ad 8c]
Seat 7: Tom (small blind) folded before Flop
Seat 9: Ugo (big blind) folded before Flop
`;

export const STARS_ZOOM = `PokerStars Zoom Hand #200100200300:  Hold'em No Limit ($0.01/$0.02) - 2026/01/10 20:15:01 ET
Table 'Halley' 6-max Seat #1 is the button
Seat 1: Sam ($2 in chips)
Seat 2: Lou ($2.35 in chips)
Seat 3: Heros ($2 in chips)
Seat 4: Kim ($1.14 in chips)
Lou: posts small blind $0.01
Heros: posts big blind $0.02
*** HOLE CARDS ***
Dealt to Heros [7h 7d]
Kim: folds
Sam: raises $0.04 to $0.06
Lou: folds
Heros: calls $0.04
*** FLOP *** [2c 7s Kd]
Heros: checks
Sam: bets $0.07
Heros: calls $0.07
*** TURN *** [2c 7s Kd] [Jh]
Heros: checks
Sam: checks
*** RIVER *** [2c 7s Kd Jh] [3s]
Heros: bets $0.20
Sam: calls $0.20
*** SHOW DOWN ***
Heros: shows [7h 7d] (three of a kind, Sevens)
Sam: mucks hand
Heros collected $0.64 from pot
*** SUMMARY ***
Total pot $0.67 | Rake $0.03
Board [2c 7s Kd Jh 3s]
Seat 1: Sam (button) mucked [Kh Qh]
Seat 3: Heros (big blind) showed [7h 7d] and won ($0.64) with three of a kind, Sevens
`;

export const GG_MTT = `Poker Hand #TM599808286: Tournament #25313424, $3 Mystery Bounty Hold'em No Limit - Level7(400/800(120)) - 2026/05/04 13:22:01
Table '89' 8-max Seat #3 is the button
Seat 1: 5f3a91c2 (31,500 in chips)
Seat 3: 77aa01bd (18,250 in chips)
Seat 5: Hero (24,940 in chips)
Seat 6: 9c0de001 (12,905 in chips)
5f3a91c2: posts the ante 120
77aa01bd: posts the ante 120
Hero: posts the ante 120
9c0de001: posts the ante 120
Hero: posts small blind 400
9c0de001: posts big blind 800
*** HOLE CARDS ***
Dealt to 5f3a91c2
Dealt to 77aa01bd
Dealt to Hero [As Qs]
Dealt to 9c0de001
5f3a91c2: folds
77aa01bd: raises 800 to 1,600
Hero: raises 4,000 to 5,600
9c0de001: folds
77aa01bd: calls 4,000
*** FLOP *** [Ts 5s 2h]
Hero: bets 4,100
77aa01bd: raises 8,430 to 12,530 and is all-in
Hero: calls 8,430
*** TURN *** [Ts 5s 2h] [4s]
*** RIVER *** [Ts 5s 2h 4s] [Kd]
*** SHOWDOWN ***
Hero: shows [As Qs] (a flush, Ace high)
77aa01bd: shows [Jc Jd] (a pair of Jacks)
Hero collected 37,540 from pot
*** SUMMARY ***
Total pot 37,540 | Rake 0 | Jackpot 0 | Bingo 0 | Fortune 0 | Tax 0
Board [Ts 5s 2h 4s Kd]
Seat 1: 5f3a91c2 folded before Flop (didn't bet)
Seat 3: 77aa01bd (button) showed [Jc Jd] and lost with a pair of Jacks
Seat 5: Hero (small blind) showed [As Qs] and won (37,540) with a flush, Ace high
Seat 6: 9c0de001 (big blind) folded before Flop
`;

export const GG_CASH = `Poker Hand #RC2917912634: Hold'em No Limit ($0.05/$0.10) - 2026/06/19 09:12:31
Table 'NLHWhite64' 6-max Seat #2 is the button
Seat 1: a1b2c3d4 ($10 in chips)
Seat 2: Hero ($13.40 in chips)
Seat 4: e5f6a7b8 ($10 in chips)
Seat 5: 0a0b0c0d ($22.15 in chips)
e5f6a7b8: posts small blind $0.05
0a0b0c0d: posts big blind $0.1
*** HOLE CARDS ***
Dealt to a1b2c3d4
Dealt to Hero [Ah Kd]
Dealt to e5f6a7b8
Dealt to 0a0b0c0d
a1b2c3d4: folds
Hero: raises $0.15 to $0.25
e5f6a7b8: folds
0a0b0c0d: calls $0.15
*** FLOP *** [7c 3s Ac]
0a0b0c0d: checks
Hero: bets $0.18
0a0b0c0d: folds
Uncalled bet ($0.18) returned to Hero
*** SHOWDOWN ***
Hero collected $0.52 from pot
*** SUMMARY ***
Total pot $0.55 | Rake $0.02 | Jackpot $0.01 | Bingo $0 | Fortune $0 | Tax $0
Board [7c 3s Ac]
Seat 2: Hero (button) collected ($0.52)
`;

export const PARTY_MTT = `***** Hand History For Game 20987654321 *****
350/700 Tourney Texas Holdem Game Table (NL) (MTT Tournament #301084002) (Buyin $5.0 + $0.5) - Sun Apr 25 17:30:03 EDT 2021
Table (301084002) Table #68 (Real Money) -- Seat 2 is the button
Total number of players : 3/8
Seat 1: Lia (15123)
Seat 2: Heros (13360)
Seat 4: Noe (18700)
Lia posts ante (85)
Heros posts ante (85)
Noe posts ante (85)
Noe posts small blind (350)
Lia posts big blind (700)
** Dealing down cards **
Dealt to Heros [ Ad, Ah ]
Heros raises 1500 to 1500
Noe folds
Lia raises 14338 to 15038
Lia is all-In.
Heros calls (11775)
Heros is all-In.
** Dealing Flop ** : [ 7s, 9c, 5s ]
** Dealing Turn ** : [ 3s ]
** Dealing River ** : [ Qc ]
** Summary **
Main Pot: 27155
Board: [ 7s, 9c, 5s, 3s, Qc ]
Lia balance 1763, lost 13360 [ Kd, Kh ] [ a pair of kings -- Kd,Kh,Qc,9c,7s ]
Heros balance 27155, bet 13360, collected 27155, net +13795 [ Ad, Ah ] [ a pair of aces -- Ad,Ah,Qc,9c,7s ]
Noe balance 18265, lost 435 (folded)
`;

/** PMU : montants « 0,05€ », tableau écrit après les actions, dernière main encore en cours d'écriture. */
export const IPOKER_CASH = `<?xml version="1.0" encoding="utf-8"?>
<session sessioncode="7000000001">
 <general>
  <client_version>26.7.1.32</client_version>
  <mode>real</mode>
  <gametype>Holdem NL 0,02€/0,05€</gametype>
  <tablename>Montfort, 810000001</tablename>
  <tablecurrency>EUR</tablecurrency>
  <smallblind>0,02€</smallblind>
  <bigblind>0,05€</bigblind>
  <gamecount>3</gamecount>
  <startdate>2026-10-01 20:15:02</startdate>
  <currency>EUR</currency>
  <nickname>Heros</nickname>
  <tablesize>6</tablesize>
 </general>
 <game gamecode="12000000001">
  <general>
   <startdate>2026-10-01 20:15:02</startdate>
   <players>
    <player bet="0€" chips="5,00€" dealer="0" name="Lia" seat="1" win="0€"/>
    <player bet="0,15€" chips="6,10€" dealer="1" name="Max" seat="3" win="0€"/>
    <player bet="0,02€" chips="4,00€" dealer="0" name="Zoé" seat="5" win="0€"/>
    <player bet="2,35€" chips="5,00€" dealer="0" name="Heros" rakeamount="0,24€" seat="6" win="4,63€"/>
    <player bet="2,35€" chips="2,35€" dealer="0" name="O&apos;Neil &amp; co" seat="8" win="0€"/>
    <player bet="0€" chips="7,20€" dealer="0" name="Tom" seat="10" win="0€"/>
   </players>
  </general>
  <round no="0">
   <action no="1" player="Zoé" sum="0,02€" type="1"/>
   <action no="2" player="Heros" sum="0,05€" type="2"/>
  </round>
  <round no="1">
   <cards player="Lia" type="Pocket">X X</cards>
   <cards player="Heros" type="Pocket">SA HA</cards>
   <cards player="O&apos;Neil &amp; co" type="Pocket">D10 C10</cards>
   <action no="3" player="O&apos;Neil &amp; co" sum="0,15€" type="23"/>
   <action no="5" player="Lia" sum="0€" type="0"/>
   <action no="4" player="Tom" sum="0€" type="0"/>
   <action no="6" player="Max" sum="0,15€" type="3"/>
   <action no="7" player="Zoé" sum="0€" type="0"/>
   <action no="8" player="Heros" sum="0,65€" type="23"/>
   <action no="9" player="O&apos;Neil &amp; co" sum="2,20€" type="7"/>
   <action no="10" player="Max" sum="0€" type="0"/>
   <action no="11" player="Heros" sum="1,70€" type="3"/>
  </round>
  <round no="2">
   <cards type="Flop">H7 DK C2</cards>
  </round>
  <round no="3">
   <cards type="Turn">SK</cards>
  </round>
  <round no="4">
   <cards type="River">H10</cards>
  </round>
 </game>
 <game gamecode="12000000002">
  <general>
   <startdate>2026-10-01 20:16:40</startdate>
   <players>
    <player bet="0,35€" chips="5,00€" dealer="0" name="Lia" seat="1" win="0€"/>
    <player bet="0€" chips="5,95€" dealer="0" name="Max" seat="3" win="0€"/>
    <player bet="0€" chips="3,98€" dealer="1" name="Zoé" seat="5" win="0€"/>
    <player bet="0,85€" chips="7,28€" dealer="0" name="Heros" seat="6" win="0,71€"/>
    <player bet="0,05€" chips="5,00€" dealer="0" name="Ines" seat="8" win="0€"/>
   </players>
  </general>
  <round no="0">
   <action no="1" player="Heros" sum="0,02€" type="1"/>
   <action no="2" player="Ines" sum="0,05€" type="2"/>
  </round>
  <round no="1">
   <cards player="Heros" type="Pocket">C9 C8</cards>
   <action no="3" player="Lia" sum="0,15€" type="23"/>
   <action no="4" player="Max" sum="0€" type="0"/>
   <action no="5" player="Zoé" sum="0€" type="0"/>
   <action no="6" player="Heros" sum="0,13€" type="3"/>
   <action no="7" player="Ines" sum="0€" type="0"/>
  </round>
  <round no="2">
   <action no="8" player="Heros" sum="0€" type="4"/>
   <action no="9" player="Lia" sum="0,20€" type="5"/>
   <action no="10" player="Heros" sum="0,70€" type="23"/>
   <action no="11" player="Lia" sum="0€" type="0"/>
   <cards type="Flop">C7 D6 H2</cards>
  </round>
 </game>
 <game gamecode="12000000003">
  <general>
   <startdate>2026-10-01 20:18:11</startdate>
   <players>
    <player bet="0€" chips="4,65€" dealer="0" name="Lia" seat="1" win="0€"/>
`;

/** Twister : jetons, gain du tournoi dans l'en-tête, mise rendue comprise dans le gain (anciennes versions). */
export const IPOKER_TWISTER = `<?xml version="1.0" encoding="utf-8"?>
<session sessioncode="7000000002">
 <general>
  <mode>real</mode>
  <gametype>Holdem NL</gametype>
  <tablename>Twister 2€, 825000001</tablename>
  <startdate>2026-10-02 21:00:00</startdate>
  <currency>EUR</currency>
  <nickname>Heros</nickname>
  <tournamentname>Twister 2€</tournamentname>
  <place>1</place>
  <buyin>1,39€+0,14€+0,47€</buyin>
  <totalbuyin>2,00€</totalbuyin>
  <win>4,00€</win>
 </general>
 <game gamecode="5600000001">
  <general>
   <startdate>2026-10-02 21:01:12</startdate>
   <players>
    <player seat="3" name="Heros" chips="500" dealer="1" win="830" bet="500" rebuy="0" addon="0" />
    <player seat="6" name="Ana" chips="1,180" dealer="0" win="0" bet="10" rebuy="0" addon="0" />
    <player seat="10" name="Bob" chips="320" dealer="0" win="0" bet="320" rebuy="0" addon="0" />
   </players>
  </general>
  <round no="0">
   <action no="1" player="Ana" type="1" sum="10" cards="[cards]"/>
   <action no="2" player="Bob" type="2" sum="20" cards="[cards]"/>
  </round>
  <round no="1">
   <cards type="Pocket" player="Heros">SK DK</cards>
   <cards type="Pocket" player="Ana">X X</cards>
   <cards type="Pocket" player="Bob">C5 H5</cards>
   <action no="3" player="Heros" type="7" sum="500"/>
   <action no="4" player="Ana" type="0" sum="0"/>
   <action no="5" player="Bob" type="7" sum="300"/>
  </round>
  <round no="2">
   <cards type="Flop" player="">D9 C10 CJ</cards>
  </round>
  <round no="3">
   <cards type="Turn" player="">D3</cards>
  </round>
  <round no="4">
   <cards type="River" player="">CA</cards>
  </round>
 </game>
</session>
`;

export const BETCLIC_CASH = `*** HEADER ***
Site: Betclic.fr
Game Mode: Cash Game
Game Type: NL Texas Hold'em
Game Name: NLHE 0.05/0.10 6 Max
Game ID: 01K6000000000000000000GAME
Hand ID: 01K6000000000000000000HND1
Date & Time: 2026-10-03 19:30:05 (UTC)
Table ID: 01K6000000000000000000TABL
Blinds: €0.05/€0.10
Total Pot: €4.05
Rake: €0.20

*** PLAYERS ***
Seat 1: Léa du 13 (€10.00) [BB]
Seat 3: Heros (€9.50) [BTN Hero]
Seat 4: Noé (€3.10) [SB]

*** HOLE CARDS ***
Heros: [Ac Kd]

*** PRE-FLOP ***
19:30:05 - Noé: Posts SB €0.05
19:30:05 - Léa du 13: Posts BB €0.10
19:30:09 - Heros: Raises to €0.25
19:30:12 - Noé: Folds
19:30:13 - Noé: Sits out
19:30:15 - Léa du 13: Calls €0.15

*** FLOP *** [Ah 7d 2s]
19:30:20 - Léa du 13: Checks
19:30:24 - Heros: Bets €0.25
19:30:30 - Léa du 13: Calls €0.25

*** TURN *** [Ah 7d 2s 9c]
19:30:33 - Léa du 13: Checks
19:30:40 - Heros: Bets €1.50
19:30:52 - Léa du 13: Calls €1.50

*** RIVER *** [Ah 7d 2s 9c Tc]
19:30:55 - Léa du 13: Checks
19:31:01 - Heros: Checks

*** SHOWDOWN ***
Léa du 13 shows [7h 8h] (Pair) [7h 7d Ah Tc 9c]
Heros shows [Ac Kd] (Pair) [Ac Ah Kd Tc 9c]

*** SUMMARY ***
Heros wins main pot of €3.85

------------

*** HEADER ***
Site: Betclic.fr
Game Mode: Cash Game
Game Type: NL Texas Hold'em
Game Name: NLHE 0.05/0.10 6 Max
Game ID: 01K6000000000000000000GAME
Hand ID: 01K6000000000000000000HND2
Date & Time: 2026-10-03 19:32:00 (UTC)
Table ID: 01K6000000000000000000TABL
Blinds: €0.05/€0.10
Total Pot: €0.45
Rake: €0.00

*** PLAYERS ***
Seat 1: Léa du 13 (€8.00) [SB]
Seat 3: Heros (€11.35) [BB Hero]
Seat 4: Noé (€3.05) [BTN]

*** HOLE CARDS ***
Heros: [8c 3d]

*** PRE-FLOP ***
19:32:00 - Léa du 13: Posts SB €0.05
19:32:00 - Heros: Posts BB €0.10
19:32:04 - Noé: Raises to €0.30
19:32:08 - Léa du 13: Folds
19:32:11 - Heros: Folds

*** SUMMARY ***
Noé wins main pot of €0.45
`;

export const BETCLIC_KO = `*** HEADER ***
Site: Betclic.fr
Game Mode: Tournament
Game Type: NL Texas Hold'em
Tournament Type: SKO
Game Name: LE DEFI
Game ID: 01K6000000000000000000TOUR
Buy In: 5.00€
Hand ID: 01K6000000000000000000HND3
Date & Time: 2026-10-04 20:10:00 (UTC)
Table ID: 01K6000000000000000000TAB2
Ante: 100
Blinds: 400/800
Total Pot: 8500
Rake: 0

*** PLAYERS ***
Seat 1: Heros (11200, €2.50 bounty) [BTN Hero]
Seat 2: Ana (3600, €1.25 bounty) [SB]
Seat 3: Bob (40000, €1.25 bounty) [BB]

*** HOLE CARDS ***
Heros: [As Qs]
Ana: [Jd Jc]

*** PRE-FLOP ***
20:10:00 - Heros: Posts Ante 100
20:10:00 - Ana: Posts Ante 100
20:10:00 - Bob: Posts Ante 100
20:10:01 - Ana: Posts SB 400
20:10:01 - Bob: Posts BB 800
20:10:08 - Heros: Raises to 1600
20:10:15 - Ana: Raises to 3500 and is all-in
20:10:17 - Bob: Folds
20:10:22 - Heros: Calls 1900

*** FLOP *** [Qc 8h 2d]

*** TURN *** [Qc 8h 2d 5s]

*** RIVER *** [Qc 8h 2d 5s 3c]

*** SHOWDOWN ***
Ana shows [Jd Jc] (Pair) [Jd Jc Qc 8h 5s]
Heros shows [As Qs] (Pair) [Qs Qc As 8h 5s]

*** SUMMARY ***
Heros wins main pot of 8100
Heros wins €1.25 for eliminating Ana (x1), Heros own bounty increases from €2.50 to €3.75
Ana finished 13th and wins 9.10 EUR
------------

*** HEADER ***
Site: Betclic.fr
Game Mode: Tournament
Game Type: NL Texas Hold'em
Tournament Type: SKO
Game Name: LE DEFI
Game ID: 01K6000000000000000000TOUR
Buy In: 5.00€
Hand ID: 01K6000000000000000000HND4
Date & Time: 2026-10-04 20:12:00 (UTC)
Table ID: 01K6000000000000000000TAB2
Ante: 100
Blinds: 400/800
Total Pot: 31300
Rake: 0

*** PLAYERS ***
Seat 1: Heros (15600, €3.75 bounty) [SB Hero]
Seat 3: Bob (39100, €1.25 bounty) [BB]

*** HOLE CARDS ***
Heros: [Kh Th]
Bob: [Ad 9d]

*** PRE-FLOP ***
20:12:00 - Heros: Posts Ante 100
20:12:00 - Bob: Posts Ante 100
20:12:01 - Heros: Posts SB 400
20:12:01 - Bob: Posts BB 800
20:12:08 - Heros: Raises to 15500 and is all-in
20:12:15 - Bob: Calls 14700

*** FLOP *** [Qc 8h 2d]

*** TURN *** [Qc 8h 2d 5s]

*** RIVER *** [Qc 8h 2d 5s 3c]

*** SHOWDOWN ***
Heros shows [Kh Th] (High Card) [Kh Qc Th 8h 5s]
Bob shows [Ad 9d] (High Card) [Ad Qc 9d 8h 5s]

*** SUMMARY ***
Bob wins main pot of 31200
Bob wins €1.88 for eliminating Heros (x0.5), Bob own bounty increases from €1.25 to €3.12
Heros finished 12th and wins 9.40 EUR
`;

export const UNIBET_CASH = `Unibet Hand #2000000001 - 0.05/0.10 - No Limit Hold'Em - UTC 18:05:10 2026/10/05
Table "90000001" 6-max
*** Seated players ***
Seat 1: Ana (€10.00)
Seat 2: Bob (€4.77) (sitting out)
Seat 4: Heros[Unibet_0123456789abcdef] (€10.00)
Seat 6: Kim (€6.00)
*** Blinds and button ***
Kim has the button
Ana posts small blind €0.05
Heros[Unibet_0123456789abcdef] posts big blind €0.10
*** Hole cards ***
Dealt in Ana
Dealt to Heros[Unibet_0123456789abcdef] [Ks Kd]
Dealt to Kim [As Ah]
*** Preflop ***
Kim raises €0.25 to €0.25
Ana folds
Heros[Unibet_0123456789abcdef] raises €0.80 to €0.90
Kim calls €0.65
*** Flop *** [Kh 7s 2d]
Heros[Unibet_0123456789abcdef] bets €1.00
Kim raises €5.10 to €5.10, and is all-in
Heros[Unibet_0123456789abcdef] raises €8.10 to €9.10, and is all-in
Uncalled bet returned to Heros[Unibet_0123456789abcdef]: €4.00
*** Turn *** [Kh 7s 2d] [9c]
*** River *** [Kh 7s 2d] [9c] [3h]
*** Showdown ***
Heros[Unibet_0123456789abcdef] shows [Ks Kd], Three of a kind, Kings
Kim shows [As Ah], A pair of Aces
Heros[Unibet_0123456789abcdef] wins €11.45
*** Summary ***
Total pot €12.05 Rake €0.60
Seat 1: Ana: bet €0.05 and won €0, net result: €-0.05
Seat 4: Heros[Unibet_0123456789abcdef]: bet €6 and won €11.45, net result: €5.45
Seat 6: Kim: bet €6 and won €0, net result: €-6
`;

export const UNIBET_SPIN = `Unibet Hand #2000000002, Tournament #70000001, €9.30 + €0.70 - 10.00/20.00 - No Limit Hold'Em - Total prize €30 - UTC 18:36:14 2026/10/05
Table "80000001" 3-max
*** Seated players ***
Seat 1: Heros[Unibet_0123456789abcdef] (980)
Seat 3: Ana (520)
*** Blinds and button ***
Heros[Unibet_0123456789abcdef] has the button
Heros[Unibet_0123456789abcdef] posts small blind 10
Ana posts big blind 20
*** Hole cards ***
Dealt to Heros[Unibet_0123456789abcdef] [Qd Qs]
Dealt to Ana [Ac 3c]
*** Preflop ***
Heros[Unibet_0123456789abcdef] raises 30 to 40
Ana raises 500 to 520, and is all-in
Heros[Unibet_0123456789abcdef] calls 480
*** Showdown ***
*** Flop *** [5h 4s 7s]
*** Turn *** [5h 4s 7s] [Qh]
*** River *** [5h 4s 7s] [Qh] [Kd]
Heros[Unibet_0123456789abcdef] shows [Qd Qs], Three of a kind, Queens
Ana shows [Ac 3c], High card
Heros[Unibet_0123456789abcdef] wins 1040
Heros[Unibet_0123456789abcdef] wins bounty, €0.50
Ana finished the tournament in 2nd place
Heros[Unibet_0123456789abcdef] finished the tournament in 1st place, and won €30
*** Summary ***
Total pot 1040
Seat 1: Heros[Unibet_0123456789abcdef]: bet 520 and won 1040, net result: 520
Seat 3: Ana: bet 520 and won 0, net result: -520
`;
