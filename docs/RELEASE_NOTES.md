## RockForge 0.12.0 beta 21

### Automatic sync (experimental)

- **"Sync automatically" respects the corrections you already made by hand.** Those stay where you put them and only the bars between them are aligned. If a place comes out wrong, correct it and press again. It counts the corrections still pending, not those already applied with a rebuild. To start from scratch, untick "Keep the corrections I already made by hand".
- **It fails less after a rest.** Some bars could slip by more than half a second in songs with no drums and with rests; now they stay in place. The analysis takes about one second longer per song. Measured on synthesized songs and tried on two real ones so far, so check the result by ear.
- **The start of the song no longer loses its correction** on tracks that follow the "Main track".

### New

- **The Wwise tones are ready sooner** (with Wwise 2013 installed). The render starts when the project opens, the track on screen first, and each tone is a single render however many changes the song has.
- **Play waits for the tones.** With a tone chosen in "Preview tone", Play is grey until Wwise has finished the track on screen, and says which tone and step it is on. After you edit notes or the sync, Play stays available.
- **The panel beside the score can be collapsed**, to leave the room to the score.
- **Scrollbars that match the app**, dark and thin.

### Fixes

- **The notes' sound for Wwise is prepared in seconds.** In a dense song played in a single tone it could take minutes, with nothing happening on screen.
- **A stuck Wwise is stopped and tried again**, instead of being waited for without end.
- **Notes up to 40 ms early or late in the Wwise sound.**
- **The "preview" button under the score is now called "Notes only" and answers at once**, from the first note after the cursor. It used to play the intro's silence first and seemed to do nothing.
- **Choosing a position on the song's bar takes the score there.**

---

## RockForge 0.12.0 beta 21

### Sincronização automática (experimental)

- **«Sincronizar automaticamente» respeita as correções que já fizeste à mão.** Ficam onde as puseste e só os compassos entre elas são alinhados. Se um sítio sair mal, corrige-o e carrega outra vez. Contam as correções ainda pendentes, não as que já aplicaste com uma reconstrução. Para recomeçar do zero, desliga «Manter as correções que já fiz à mão».
- **Falha menos depois de uma pausa.** Em músicas sem bateria e com pausas, alguns compassos podiam escorregar mais de meio segundo; agora ficam no sítio. A análise demora mais cerca de um segundo por música. Por enquanto foi medido em músicas sintetizadas e experimentado em duas reais, por isso confirma o resultado de ouvido.
- **O início da música já não perde a correção** nas pistas que seguem a «Pista principal».

### Novidades

- **Os tons no Wwise ficam prontos mais cedo** (com o Wwise 2013 instalado). O render começa ao abrir o projeto, primeiro a pista no ecrã, e cada tom é um só render, por muitas trocas que a música tenha.
- **O Play espera pelos tons.** Com um tom escolhido em «Testar tom», o Play fica cinzento até o Wwise acabar a pista no ecrã, e diz em que tom e em que passo vai. Depois de editares notas ou a sincronização, o Play continua disponível.
- **O painel ao lado da partitura pode ser recolhido**, para deixar o espaço à partitura.
- **Barras de deslocamento com o aspeto da aplicação**, escuras e finas.

### Correções

- **O som das notas para o Wwise prepara-se em segundos.** Numa música densa tocada num só tom podia levar minutos, sem nada a acontecer no ecrã.
- **Um Wwise preso é parado e tenta-se outra vez**, em vez de ficar à espera sem fim.
- **Notas até 40 ms adiantadas ou atrasadas no som do Wwise.**
- **O botão «pré-visualizar», por baixo da partitura, passa a chamar-se «Só as notas» e responde logo**, a partir da primeira nota depois do cursor. Antes tocava primeiro o silêncio da introdução e parecia não fazer nada.
- **Escolher uma posição na barra da música leva a partitura até lá.**
