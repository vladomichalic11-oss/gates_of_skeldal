# Kováč a vylepšovanie predmetov (plán, web verzia)

Stav: návrh. Lokácia kováča: CAREDBAR.MAP, sektor 603 (x10,y32), západná stena (dir 3),
dekoračné dvere (prim CAREW01A, sec CAREA01A, action 0), za nimi nie je sektor.

Zistenia z dát: steny = 1 obrázok spredu (500x750, horná časť 500x320 je prízemie)
+ 1 bočný; dvere sú prekryvná animácia (CAREA01A..04A, 500x270). Ikony predmetov
55x45 px, 256 farieb, knižnice po 18. Šípy už majú počet v user_value (PL_SIP).

## Kroky
1. Materiály + drop (bez stakovania)
2. Stakovanie materiálov v batohu (iba materiály, počet v TITEM.rezerva)
3. Kováč (obrazovka s obrázkom kováča) + vylepšenie +1..+N (duplic_item, meno "X +1")
4. Vlastné dvere a štít v meste (perspektívne textúry steny)
5. Enchanty

## Materiály - návrh podľa skutočných príšer v hre (čaká na schválenie)
- Skřet (všetky varianty, SKRETI 45) -> Skřetí tesák
- Stryga (SKRETI 14) -> Dráp strygy
- Dryada / Dryada u trunu (lučištnice, LESDRIAD 34) -> Tětiva dryády
- Apagh, Apagh číhač (LESZA 27) -> Tesák apagha
- Bruxa (LESZA 7) -> Upíří blána
- Duch (LESZACAR 7, SOUTESKA 8) -> Esence ducha
- Knecht * (NEVIDITE 36) -> Černá ocel
- Mnich * (NEVIDITE 34) -> Rituální pečeť
- Piraňa (PODVODOU 67) -> Piraní zub
- Vodní element (PODVODOU 9) -> Vodní krystal
- Pavouk (PODZEMI 10) -> Pavoučí vlákno
- Grifon, Grifon číhač (VET_HORA 10) -> Grifoní dráp
- Ledový drak (JESKYNE 2) -> Dračí šupina
Troll (1x, P_LESY_1) a Zenox (1x, P_LESY_2, dialóg) sú jedinečné - nehodia sa.
"Temný rytíř" a "Pwok" v hre nie sú.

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
