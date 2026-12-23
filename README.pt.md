# <img src="assets/rockforge-256.png" alt="" width="44" valign="middle"> RockForge

[English](README.md) · **Português**

Transforma um **ficheiro Guitar Pro** — ou o PDF ou uma imagem de uma tablatura, ou um link do
Songsterr — e a **gravação** da música numa **música personalizada para o Rocksmith 2014 (CDLC)**:
um `.psarc` jogável e um projeto do DLC Builder. **Beta**: pronto a usar, ainda em testes antes
da 1.0. Acerta as notas à gravação de ouvido, edita notas,
tons e letra, e instala a música no jogo com um clique.

[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)](LICENSE)
[![Última versão (beta)](https://img.shields.io/github/v/release/F100Pilot/RockForge?include_prereleases)](https://github.com/F100Pilot/RockForge/releases)
[![CI](https://github.com/F100Pilot/RockForge/actions/workflows/ci.yml/badge.svg)](https://github.com/F100Pilot/RockForge/actions/workflows/ci.yml)

[![Paga-me um café](https://img.shields.io/badge/Paga--me%20um%20caf%C3%A9-PayPal-0070ba?style=for-the-badge&logo=paypal&logoColor=white)](https://paypal.me/F100Pilot)

[![O RockForge a tocar uma música: a pista 3D por cima da partitura — clica para ver o vídeo tutorial completo](docs/media/demo-pt.webp)](docs/media/tutorial-pt.mp4)

▶ **[Ver o vídeo tutorial](docs/media/tutorial-pt.mp4)** (9 min, com legendas e capítulos): todas as páginas da aplicação, de um ficheiro Guitar Pro até à música instalada no jogo.

## O que faz

- **Lê Guitar Pro 3, 4, 5 e 7/8 (`.gp`)** com exatidão: notas, trastes, técnicas (bends, slides,
  hammer-ons/pull-offs, palm mute, harmónicos, vibrato, ligaduras), capo, mudanças de andamento,
  secções e letra. As repetições, voltas e saltos D.S./D.C. são tocados pela ordem.
- **Sem ficheiro Guitar Pro?** Importa a tab de um link do **Songsterr** (com os tempos de cada
  compasso no vídeo, marcados por pessoas, ou o próprio andamento da tab), ou converte um **PDF ou
  imagem** da tab com o [PDF-to-GP5](https://github.com/F100Pilot/PDF-to-GP5).
- **A gravação**: o teu ficheiro de áudio, o áudio que vem dentro de um ficheiro Guitar Pro 8, ou o
  áudio de um vídeo do YouTube.
- **As duas saídas, sempre**: um **`.psarc`** nativo e jogável e um projeto do **DLC Builder**
  (`.rs2dlc` + XML Song2014 + áudio + capa), para poderes acabar ou ajustar a música no DLC Builder.
- **Arranjos Lead, Rhythm, Combo, Bass e alternativos**, cada um sincronizado à parte e com o nome
  que o jogo lhe dá. Uma pista de baixo de 4 ou 5 cordas torna-se o arranjo Bass (afinações graves
  em A220, se quiseres). Duas pistas do Guitar Pro podem **juntar-se num só arranjo**, nos
  compassos que escolheres.
- **Sincronização que confirmas de ouvido**: um modo *Simples* com um guia de quatro passos e um
  **projeto de exemplo** para aprender; início da música, ajuste do BPM, "Corrigir daqui" (fixa uma
  nota e mede o andamento daí em diante), marcar os compassos a tocar enquanto a música passa,
  arrastar notas ou trechos inteiros, alinhar um compasso, mudar o andamento de um compasso. Para
  ver onde a tab e a gravação diferem: os ataques e as barras de áudio da gravação sobre a
  partitura, um metrónomo nos tempos do arranjo e uma sincronização automática experimental. Os
  pontos de sincronização do Guitar Pro 8 e os tempos dos compassos do Songsterr são usados
  diretamente.
- **Editar na partitura**: trastes, técnicas, forma dos bends e slides, inserir, apagar ou arrastar
  notas, copiar e colar, passar notas entre dois arranjos mostrados um por cima do outro, secções,
  posições da mão (FHP). Desfazer e refazer tudo; as edições por aplicar ficam guardadas se a
  página fechar.
- **Ouvir e ver**: repetição A–B e reprodução mais lenta; a mistura completa, um instrumento
  separado (Demucs) ou cada arranjo sintetizado à parte; um braço que pode mostrar todas as notas da
  afinação; uma **pista 3D** ao estilo do Rocksmith.
- **Tocar com a guitarra (experimental)**: liga a guitarra (Real Tone Cable) e vê cada nota e
  acorde marcado como certo, atrasado, errado ou falhado.
- **Tons** com os amplificadores, colunas e pedais do jogo; mudanças de tom ao longo da música, por
  pista; um tom sugerido para cada parte; uma audição aproximada; uma biblioteca de tons; os
  tons das músicas que já tens, lidos da tua pasta `dlc`.
- **Tons com IA**: pergunta ao Claude, ao GPT, ao Gemini, ao OpenRouter ou a um modelo no teu
  computador (Ollama) que tons a música usa, só para as pistas que escolheres, ou cola a resposta
  de qualquer assistente; revês tudo antes de aplicar.
- **Letra** do ficheiro Guitar Pro, do LRCLIB ou da gravação (WhisperX), sincronizada com a voz e
  editável palavra a palavra, também ao lado da partitura.
- **Capa, álbum e ano** procurados online (iTunes, MusicBrainz), de um link de qualquer imagem ou
  colados.
- **Uma versão sem um instrumento**: uma faixa de acompanhamento sem o baixo separado (ou a
  guitarra, a voz…), para tocares tu essa parte.
- **Dificuldade dinâmica**, dedilhação dos acordes, formas de mão, notas ligadas e arpejos no
  `.psarc` nativo.
- **Verificar o `.psarc`** contra as falhas que já fizeram o jogo fechar, **instalá-lo** na pasta
  `dlc` do jogo com um clique, e escolher o AppID que usa.
- **De volta ao Guitar Pro**: escreve os andamentos corrigidos numa cópia do teu ficheiro, ou
  exporta o arranjo editado como um GP5 novo. Recarrega um ficheiro Guitar Pro editado sem refazer
  a sincronização.
- **Projetos**: guarda um projeto inteiro num ficheiro (`.rfproj`) para o mudar de computador ou
  partilhar, guarda sozinho uma cópia de cada música na pasta do **Google Drive** (ou outra), cria um álbum de uma vez (lote), volta à versão anterior depois de reconstruir.
- Interface em **português e inglês**. Corre no teu computador. Os teus ficheiros ficam lá, a não ser que ligues o
  backup para uma pasta do Google Drive; só se perguntares a uma IA é que o pedido sai, e a gravação só se a escolheres enviar.

| | |
|---|---|
| ![Página dos projetos](docs/media/home-pt.webp) | ![Um projeto: a capa, o progresso e os seis blocos](docs/media/project-pt.webp) |
| ![O ecrã Sincronizar: a partitura sobre a onda da gravação, com as ferramentas à direita](docs/media/score-pt.webp) | ![Pista 3D](docs/media/highway-pt.webp) |
| ![O ecrã Tons](docs/media/tones-pt.webp) | ![O ecrã Jogo: a lista "Antes de usar" e Instalar no jogo](docs/media/export-pt.webp) |
| ![Tons com IA: escreve onde se ouve a Lead e pede só os tons dela](docs/media/tones-ai-pt.webp) | ![O que a IA respondeu: cada tom e onde entra, para rever antes de aplicar (resposta de exemplo)](docs/media/tones-ai-plan-pt.webp) |
| ![Novo projeto: uma pista para cada arranjo](docs/media/new-pt.webp) | ![Definições](docs/media/settings-pt.webp) |

### Vídeo tutorial

[tutorial-pt.mp4](docs/media/tutorial-pt.mp4) — feito com uma música inventada, cada passo no ecrã com uma legenda:

| | |
|---|---|
| 0:03 | A página inicial |
| 0:25 | Novo projeto: ficheiro, pistas, gravação, detalhes |
| 1:11 | O centro do projeto: o que falta, os seis blocos, Simples e Avançado, o braço |
| 1:53 | A partitura e o leitor: pistas, trecho, som, vista |
| 2:44 | Sincronizar: início, BPM, «Corrigir daqui», arrastar, automático, marcar a pista |
| 3:57 | Notas: editar, mover, acrescentar, secções, duas pistas |
| 4:30 | A pista 3D e o braço da guitarra |
| 5:16 | Tons |
| 5:46 | Tons com IA: escolher o assistente, pedir só para uma pista, ver e aplicar |
| 6:48 | Letra e capa |
| 7:14 | Construir |
| 7:38 | Jogo: verificar, instalar, descarregar, exportar |
| 8:08 | Definições e lote (álbum) |

## O que não faz

- **Não transcreve áudio em notas.** As notas vêm de uma tablatura (Guitar Pro, Songsterr, PDF). A
  transcrição automática foi medida em cerca de uma nota em cada três em músicas reais, por isso
  não é oferecida.
- **A sincronização é confirmada por ti.** As ferramentas tornam-na rápida, mas cada pista
  confirma-se de ouvido.
- Ficheiros **Guitar Pro 6** (`.gpx`) não são suportados — exporta-os como GP5 ou GP7. Um baixo
  de 6 cordas faz-se como guitarra (o baixo do Rocksmith tem quatro cordas; um de 5 é dobrado em
  quatro).
- Os tons são escolhidos entre o equipamento do jogo pelo carácter do som; o amplificador real de
  uma gravação não é identificado.

## Começar

**Windows — o instalador (o mais simples)**

1. Descarrega o `RockForge-<versão>-Setup.exe` (ou o `.zip` portátil) em
   [Releases](https://github.com/F100Pilot/RockForge/releases) — por agora, uma **beta**.
2. Executa-o. O instalador não tem assinatura digital, por isso o SmartScreen do Windows pode
   avisar: *Mais informações* → *Executar mesmo assim*. O `SHA256SUMS.txt` ao lado permite
   confirmar o ficheiro.
3. Abre o RockForge no menu Iniciar. Abre numa janela própria; não precisa de Python e o ffmpeg
   já vem incluído.

A versão instalada cobre todo o caminho Guitar Pro → CDLC. Os **componentes extra** — importar um
**PDF/imagem** da tablatura, as funções de **deteção** (stems, letra, tom, *Corrigir daqui*) e
descarregar o áudio de um vídeo do **YouTube** — instala-os a própria aplicação: marca-os no
instalador (vêm marcados) ou carrega em *Instalar agora* na página inicial. O RockForge descarrega
um Python 3.11 só seu com esses pacotes (cerca de 1 GB, ou 3 GB com uma GPU NVIDIA) para uma pasta
que não mexe em mais nada. A aplicação também avisa quando sai uma versão nova.

**O que precisas nos dois casos**

- Para um **`.psarc` jogável**: o **Wwise** 2019, 2021, 2022 ou 2023, instalado com o Audiokinetic
  Launcher (gratuito, com conta; a licença não permite distribuí-lo com a aplicação). Escolhe o
  **2023.1** no Launcher — o 2024/2025 que ele oferece primeiro não serve. O RockForge encontra-o
  em qualquer disco e avisa na página inicial enquanto faltar. Sem ele sai na mesma o projeto do
  DLC Builder.
- Para a música **aparecer no jogo**: o patch de CDLC (`D3DX9_42.dll`) na pasta do Rocksmith 2014,
  como para qualquer CDLC.

**Windows — a partir do código (todas as funções, atualiza-se sozinho)**

1. `git clone https://github.com/F100Pilot/RockForge.git` (ou descarrega o zip do código; sem Git
   não se atualiza sozinho).
2. Duplo clique no `start.bat`. Em cada arranque atualiza o código, vê o que falta e descarrega-o:
   o **Python 3.11**, o Git, o **ffmpeg** e o Deno com o winget do Windows, e os pacotes. A primeira
   vez são vários GB (deteção de stems, letra e tom) e demora.
3. A aplicação abre numa janela do Chrome sem barra de endereço (ou no browser predefinido, se não
   houver Chrome), em `http://localhost:8000`. Fechar essa janela desliga-a.

**macOS / Linux**

```bash
python3.11 -m pip install -e ".[psarc]"          # junta ml,lyrics para as funções de deteção
ROCKFORGE_WORKER_MODE=inprocess python3.11 -m uvicorn rockforge.interfaces.api.app:app --port 8000
```

Depois abre `http://localhost:8000`. O guia de instalação completo — a GPU, o `.exe` autónomo, o
Docker e todas as definições — está na [documentação técnica](docs/TECNICO.md).

## Documentação

| | Português | English |
|---|---|---|
| Guia do utilizador | [GUIA.md](docs/GUIA.md) | [GUIDE.en.md](docs/GUIDE.en.md) |
| Vídeo tutorial | [tutorial-pt.mp4](docs/media/tutorial-pt.mp4) | [tutorial-en.mp4](docs/media/tutorial-en.mp4) |
| Documentação técnica (instalação, configuração, compilação, Docker) | [TECNICO.md](docs/TECNICO.md) | [TECHNICAL.md](docs/TECHNICAL.md) |
| Novidades | [CHANGELOG.md](CHANGELOG.md) | [CHANGELOG.en.md](CHANGELOG.en.md) |
| Testes e as verificações manuais que o CI não faz | | [TESTING.md](TESTING.md) |
| Desenho e restrições de cada funcionalidade (para programadores) | | [CLAUDE.md](CLAUDE.md) |
| Aviso legal | [LEGAL.md](LEGAL.md) | [LEGAL.md](LEGAL.md) |

## Apoiar o projeto

O RockForge é gratuito. Se te poupa tempo, podes pagar-me um café:

[![Paga-me um café](https://img.shields.io/badge/Paga--me%20um%20caf%C3%A9-PayPal-0070ba?style=for-the-badge&logo=paypal&logoColor=white)](https://paypal.me/F100Pilot)

Relatos de erros e ideias são bem-vindos nas [Issues](https://github.com/F100Pilot/RockForge/issues).
Vê o [CONTRIBUTING.md](CONTRIBUTING.md).

## Licença e avisos

- O código está sob a [licença MIT](LICENSE). O código e os dados de terceiros mantêm as suas
  licenças ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
- O RockForge não contém músicas nem conteúdo da Ubisoft. Usa-o só com tablaturas e gravações que
  tens o direito de usar; distribuir CDLC feitos a partir de gravações protegidas é distribuição não
  autorizada. Os termos do Songsterr, do YouTube, do LRCLIB e dos serviços de capas aplicam-se a
  quem os usa. Texto completo: [LEGAL.md](LEGAL.md).
- Rocksmith é uma marca da Ubisoft Entertainment, e Guitar Pro da Arobas Music. Este projeto não
  tem ligação a nenhuma delas nem é aprovado por elas.
