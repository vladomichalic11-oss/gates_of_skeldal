# Kováč a vylepšovanie predmetov (plán, web verzia)

Stav: návrh. Lokácia kováča: CAREDBAR.MAP, sektor 603 (x10,y32), západná stena (dir 3),
dekoračné dvere (prim CAREW01A, sec CAREA01A, action 0), za nimi nie je sektor.

Zistenia z dát: steny = 1 obrázok spredu (500x750, horná časť 500x320 je prízemie)
+ 1 bočný; dvere sú prekryvná animácia (CAREA01A..04A, 500x270). Ikony predmetov
55x45 px, 256 farieb, knižnice po 18. Šípy už majú počet v user_value (PL_SIP).

## Hotové
- web-45: materiály a drop (game/materials.c, assets/materials, tools/mkicons.py v ~/tools)
- web-50: stakovanie v batohu (počet v TITEM.rezerva[9], max 999, meno "X (N)", cena a váha podľa počtu)
- web-54: kováč (game/smith.c, web/shell/smith.js): +1..+9, recepty podľa triedy predmetu (cena) a poradia oblastí,
  vylepšený predmet = unikátna kópia (rezerva[7]=pôvodný, [8]=úroveň, [10]=0x5EDB), skripty ho berú ako pôvodný (item_base_id)
- test: konzola "portal-jump CAREDBAR.MAP", "goto-sector 603 3", "add-money N", "give i<id>|x<k>"
- test: konzola "summon x<k>" (aj z JS: Module.ccall('web_console',...)), Module._web_get_materials_debug()

## Kroky
1. Materiály + drop (bez stakovania)
2. Stakovanie materiálov v batohu (iba materiály, počet v TITEM.rezerva)
3. Kováč (obrazovka s obrázkom kováča) + vylepšenie +1..+N (duplic_item, meno "X +1")
4. Vlastné dvere a štít v meste (perspektívne textúry steny)
5. Enchanty

## Materiály - priradenie (ikony 55x45 v assets/materials/)
- 00 Skřet (všetky varianty, SKRETI 45) -> Skřetí ruda - Hrubý kus rezavé rudy
- 01 Stryga (SKRETI 14) -> Strygí odvar - Zelený páchnoucí odvar
- 02 Dryada, Dryada u trunu (lučištnice, LESDRIAD 34) -> Tětiva dryády - Tenká stříbřitá tětiva
- 03 Apagh, Apagh číhač (LESZA 27) -> Tesák apagha - Ostrý zahnutý tesák
- 04 Bruxa (LESZA 7) -> Upíří blána - Svraštělá tmavě rudá blána
- 05 Duch (LESZACAR 7, SOUTESKA 8) -> Esence ducha - Mléčná mlha v lahvičce
- 06 Knecht * (NEVIDITE 36) -> Černá ocel - Úlomek tmavého plátu
- 07 Mnich * (NEVIDITE 34) -> Rituální pečeť - Malý ošoupaný kovový symbol
- 08 Piraňa (PODVODOU 67) -> Piraní zub - Drobný trojúhelníkový zub
- 09 Vodní element (PODVODOU 9) -> Vodní jádro - Zářivé modré jádro
- 10 Pavouk (PODZEMI 10) -> Pavoučí vlákno - Zamotané šedobílé vlákno (ikona prefarbená do šeda)
- 11 Grifon, Grifon číhač (VET_HORA 10) -> Grifoní dráp - Mohutný zlatohnědý dráp
- 12 Mag (Ice/Wind/podzemi, ~97) -> Magický krystal - Fialový krystal plný many
- 13 Golem z kostí (SOUTESKA 4) -> Kost golema - Popraskaná kost
Nepoužité: zvitok s pečaťou (na enchanty neskôr).
Chýba (voliteľné): Ledový drak, Ohnivý muž (28), Ohnivý drak, Tworg (11), Dryada už má.
Troll a Zenox sú jedinečné, "Temný rytíř" a "Pwok" v hre nie sú.

## Pôvodný zoznam od hráča (príšera -> materiál, popis)
- Troll -> Trollí úlomek - Kus drsného sivého kameňa
- Zenox -> Pero zenoxe - Tmavé modrasté pero
- Apagh -> Tesák apagha - Ostrý zahnutý tesák
- Bruxa -> Upíří blána - Zvráskavená tmavočervená blana
- Temný rytíř -> Černá ocel - Úlomok tmavého plátového brnenia (max 31 znakov!)
- Mnich -> Rituální pečeť - Malý opotrebovaný kovový symbol
- Grifon -> Grifoní dráp - Mohutný zlatohnedý pazúr
- Piraňa -> Piraní zub - Drobný trojuholníkový zub
- Vodní elementál -> Vodní krystal - Nepravidelný svetlomodrý kryštál (max 31 znakov!)
- Ledový drak -> Dračí šupina - Ostrá ľadovomodrá šupina
- Pwok -> Pavoučí vlákno - Zmotané sivobiele vlákno

## Otvorené otázky
- presné mená príšer v hre (Bestiár), varianty mien
- čo sa dá vylepšiť (zbrane / brnenie), bonus za +1, maximum
- riziko zlyhania pri vylepšení
- šanca dropu, cena (zlato + počty materiálov)
- ikony materiálov (štvorcové, čierne pozadie)
- čeština vs. slovenčina v texte predmetov; písmo hry nemá ä, ô
