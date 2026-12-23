## RockForge 0.12.0 beta 23

### New

- **Each tone's name says which track plays it.** “LEAD · Main distortion” and “RHYTHM · Main distortion” instead of two equal names, on the cards, in the lists and on the score. The track changes by itself when you give the tone to another one, and a tone nothing uses says “No track”.
- **“From a text” is now called “Tones with AI”.** It is the tool that asks the AI for the tones, or reads the answer you paste.
- **Claude and GPT in "Ask the AI".** In Settings → Tones and AI you can now connect Claude or GPT with your own API key, besides OpenRouter, Gemini and Ollama. The API is paid separately from the subscription, and RockForge asks before each request.
- **The AI can hear the recording.** In Tones → Tones with AI, with an AI that hears audio (Gemini, some GPT and OpenRouter models), you can also send the separated guitar or the full recording. It is off by default and always asks first, because the music leaves your computer.
- **Tell the AI where each guitar is heard.** A new box takes the passages where the Lead and the Rhythm are heard on their own ("LEAD: 0:45–1:02"); set A and B in the player and press the track to write them. Tones are asked only for the tracks you write there; if the answer brings tones for others, they are left out and you are told.
- **The request carries what RockForge measured.** After "Detect tone", the distortion, the brightness and the low end of each section and of each of those passages go too, even when you copy the request to paste it elsewhere.
- **`start.bat` checks the dependencies on every start and downloads what is missing.** Nothing has to be installed first any more: if Python 3.11, Git, ffmpeg or Deno is missing it is installed with winget, and every package is looked for too, not only when the list changes. With no internet it warns and starts with what is there, as long as the essentials are installed. Windows may ask for permission during an install. Wwise is still yours to install.
- **`start.bat` opens RockForge in a window of its own**, with no tabs or address bar, when Chrome is installed. Without Chrome it opens in the default browser, as before.

### Fixes

- **A tone asked for one track stays on that track.** Applying an AI answer (or a suggestion) for the LEAD only made every other track with no tone chosen play that tone too. They now keep what they had, and the preview names them. A project already built that way is put right with “Build”. A track you had left with no tone chosen on purpose now uses the standard tone.
- **“Read the answer” shows what it did and accepts more answers.** RockForge takes you to the result, which was drawn under the box and could be off the screen. It also reads an answer whose first `{` was left outside the block or lost in the copy.
- **The PDF converter no longer upsets the other tools' install.** Installed on its own by `start.bat`, it brought a `numpy` version that stem separation and lyric detection do not accept. The next start puts the right version back.
- **`.m4a` recordings with no warnings when analysed.** RockForge converts them with ffmpeg before measuring attacks, tempo, tuning and tone, instead of using a reader that is going away. The results are the same.

---

## RockForge 0.12.0 beta 23

### Novidades

- **O nome de cada tom diz em que pista toca.** «LEAD · Main distortion» e «RHYTHM · Main distortion» em vez de dois nomes iguais, nos cartões, nas listas e na partitura. A pista muda sozinha quando dás o tom a outra, e um tom que ninguém usa diz «Sem pista».
- **«De um texto» chama-se agora «Tons com IA».** É a ferramenta que pede os tons à IA, ou lê a resposta que colares.
- **Claude e GPT em «Perguntar à IA».** Em Definições → Tons e IA podes agora ligar o Claude ou o GPT com a tua chave da API, além do OpenRouter, do Gemini e do Ollama. A API é paga à parte da assinatura, e o RockForge pergunta antes de cada pedido.
- **A IA pode ouvir a gravação.** Em Tons → Tons com IA, com uma IA que ouve áudio (Gemini, alguns modelos GPT e do OpenRouter), podes enviar também a guitarra separada ou a gravação completa. Está desligado de origem e pergunta sempre antes, porque a música sai do teu computador.
- **Diz à IA onde se ouve cada guitarra.** Uma caixa nova leva os trechos em que a Lead e a Rhythm se ouvem sozinhas («LEAD: 0:45–1:02»); marca A e B no leitor e carrega na pista para os escrever. Só são pedidos tons para as pistas que lá escreveres; se a resposta trouxer tons para outras, ficam de fora e isso é dito.
- **O pedido leva o que o RockForge mediu.** Depois de «Detetar tom», vai também a distorção, o brilho e os graves de cada secção e de cada um desses trechos, mesmo que copies o pedido para colar noutro sítio.
- **O `start.bat` verifica as dependências em cada arranque e descarrega o que faltar.** Já não é preciso instalar nada antes: se faltar o Python 3.11, o Git, o ffmpeg ou o Deno, instala-os com o winget, e vê também se todos os pacotes estão lá, e não só quando a lista muda. Sem internet, avisa e arranca com o que houver, desde que o essencial esteja instalado. O Windows pode pedir autorização numa instalação. O Wwise continua a ser instalado por ti.
- **O `start.bat` abre o RockForge numa janela só dele**, sem separadores nem barra de endereço, quando o Chrome está instalado. Sem o Chrome, abre no browser predefinido, como antes.

### Correções

- **Um tom pedido para uma pista fica só nessa pista.** Ao aplicar uma resposta da IA (ou uma sugestão) só para a LEAD, as outras pistas sem tom escolhido passavam a tocar o mesmo tom. Agora ficam com o que tinham, e a pré-visualização diz quais são. Um projeto já construído assim fica certo ao carregar em «Construir». Se numa pista tinhas deixado o tom por escolher de propósito, passa a usar o tom standard.
- **«Ler a resposta» já se vê e aceita mais respostas.** O RockForge leva-te até ao resultado, que aparecia por baixo da caixa e podia ficar fora do ecrã. E lê também uma resposta em que a primeira `{` ficou fora do bloco ou se perdeu ao copiar.
- **O conversor de PDF já não estraga a instalação das outras ferramentas.** Instalado à parte pelo `start.bat`, trazia uma versão do `numpy` que a separação de instrumentos e a deteção da letra não aceitam. O próximo arranque repõe a versão certa.
- **Gravações `.m4a` sem avisos na análise.** O RockForge converte-as com o ffmpeg antes de medir ataques, andamento, afinação e tom, em vez de usar um leitor que vai desaparecer. Os resultados são os mesmos.
