# Rozwój asystenta przy stole

Kolejne iteracje prowadzimy podczas rozmów z użytkownikiem. Celem jest dodawanie gier z opisu zasad i pomoc, która nie spowalnia graczy.

## Jak wybierać zmianę

1. Zacznij od konkretnej sytuacji przy stole. Pierwszeństwo mają zgubione aktywacje, błędna punktacja i zbędne przepisywanie danych.
2. Zapisz oczekiwany przebieg, liczbę ruchów i wynik. Sprawdź bieżące zachowanie.
3. Zaimplementuj małą zmianę. Reguły konkretnej gry trzymaj w jej module lub danych. Wspólne zachowania sprawdź w dwóch różnych grach.
4. Sprawdź cofanie, odtworzenie i starsze zapisy. Uruchom npm run typecheck i npm test. Przy zmianach w interfejsie przejdź zmieniony scenariusz i zanotuj, co wymaga testu przy stole.
5. Zapisz wynik i wybierz następne wąskie gardło. Nie wprowadzaj obowiązkowego potwierdzenia, jeśli gracz może bezpiecznie pominąć krok.

## Pierwsze sprawdzenie

- Wspólny asystent. Na Skrzydłach i Azul używają listy przypomnień zapisanej w definicji akcji. Gracz może zaznaczyć sprawdzone pozycje i je cofnąć. Nowa akcja ma własną listę. Testy silnika obejmują zapis, cofnięcie i budżet. Do sprawdzenia przy stole pozostaje wygoda przycisków.
- Moja partia. Opcjonalny bonus Miłośnik ptaszków liczy ptaki poniżej 4 punktów na planszy. Test czterech kart o wartościach 1, 1, 3 i 5 daje 3 kwalifikujące się ptaki. Progi punktów sprawdzone dla 5 i 7 kart. Test HTML obejmuje włączenie i cofnięcie.

## Następny eksperyment

Przenieść liczenie postępu celu do definicji danych. Sprawdzić dwa różne cele, zmianę stanu i cofanie. Następnie dodać małą grę testową z opisu bez zmiany kodu widoku i odnotować, których zasad nie można jeszcze wyrazić.

## Druga iteracja

Wspólne obliczenie progów działa dla Miłośnika ptaszków i dań w Zwierzęcych Rewolucjach. Zmiana wartości w kalkulatorze przelicza gwiazdki bez zapisu do arkusza. Testy obejmują granice progów, korektę w dół, interfejs kalkulatora i lokalny scenariusz pierwszej rundy. Kolejny krok to mała gra testowa z opisu oraz sprawdzenie, czy dołączenie jej wymaga zmian w widoku.

## Trzecia iteracja

Łowcy iskier to gra dla 2–4 osób z jedną kością. Plik examples/lowcy-iskier.json można wczytać przez ekran importu. Wybierz grę i „Zagraj z Asystentem”. Dane opisują przygotowanie, akcje, rotację, punktację i zakończenie. Widok oraz silnik pozostały bez zmian.

Testy przechodzą od parsera importu przez przyciski kontrolera, cofnięcie i odtworzenie aż do podium. Obejmują remis, rzut bez punktów i zmianę rozpoczynającego. To test logiki, bez fizycznej rozgrywki. Wykryte utrudnienie to dodatkowe potwierdzanie stałej nagrody i możliwość naliczenia jej dwukrotnie. Następna iteracja powinna sprawdzić opcjonalny automatyczny efekt akcji oraz cofanie go razem z ruchem bez zmiany zachowania starszych gier.

## Plansza gracza

Widok ruchu łączy akcje i edycję ptaków w rzędach siedlisk. Reakcja Oskomika zwiększa zapasy gracza bez wydawania ruchu i bez pobierania kości. Korekta wydanego nektaru pozwala uzupełnić wcześniejsze płatności. Przykład kontrolny dla drugiej rundy ma 3 ptaki w lesie, 1 na łące i 7 dostępnych ruchów.

## Jedna gra, dwa tryby przy stole

Na Skrzydłach otwiera wspólny wybór. Instrukcja prowadzi przez przygotowanie i przekazywanie tury bez wpisywania kart. Asystent rejestruje pola, pióra, kolor mocy oraz cele. Podgląd TV jest drugim oknem tej samej przeglądarki. Dziennik testowy PC pozostaje oddzielny.

Sprawdzono przygotowanie, przejście do drugiego gracza, zmianę punktów i cofanie w dwóch oknach. Pełny test samej instrukcji to 52 ruchy. Następny etap to połączenie osobnego telefonu z ekranem przez sesję stołu, z publicznym widokiem tylko do odczytu i obsługą ponownego połączenia.

## Stałe nagrody

W quick_deltas pole automatic ustawione na true włącza dodatnią nagrodę w tym samym zdarzeniu co akcja. Bez niego zachowany jest przycisk ręczny. W Łowcach iskier „Zbierz 2 iskry” od razu przekazuje turę. Przetestowano import JSON w przeglądarce, naliczenie nagrody i cofnięcie. Losowe efekty nadal wymagają wyboru. Dalszy krok to ograniczenie wyboru wyniku rzutu do jednej odpowiedzi z możliwością poprawy.

## Pilot przez sieć lokalną

Z katalogu projektu z zainstalowanym esbuild uruchom node scripts/build-table.mjs, potem node scripts/stol.mjs. Na Windows można też użyć Start-stolu.cmd po zbudowaniu HTML. Do dystrybucji spakuj HTML, stol.mjs, Start-stolu.cmd i Instrukcja-WiFi.txt razem. Bez serwera pozostaje dostępne dotychczasowe okno TV.

Test dwóch stron przez HTTP na 127.0.0.1 objął start z adresu parowania, zagranie, zmianę gracza, cofnięcie, brak uprawnień zapisu dla widoku TV, utratę połączenia i powrót. Do sprawdzenia na urządzeniach pozostają fizyczny skan QR, zapora i przeglądarka telewizora. Jeden telefon sterujący, jedna sesja serwera. Korzystaj wyłącznie w zaufanej sieci.

## Aktywacje na TV

TV wyróżnia wybrane siedlisko, numeruje brązowe moce w kolejności działania i przypomina pozostałym graczom o różowych mocach. Na początku tury pilot udostępnia rozwijane plansze do korekty. Test sprawdza kolejność, zmianę gracza i brak poleceń sterujących w danych TV.
