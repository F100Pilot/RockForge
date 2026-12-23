## RockForge 0.13.0 beta 1

### New

- **Backup of your songs to Google Drive.** In Settings → Backup you choose the Google Drive folder on this computer (or OneDrive's, Dropbox's, one on another disk) and RockForge keeps a copy of each song there after every build: the recording, the Guitar Pro file, the cover and every correction. On a new computer, or if you lose the work folder, "Restore the missing ones" brings everything back. You need the "Google Drive for desktop" program, which is what sends the files. It is off until you choose the folder.
- **Building and using it is faster.** Songs with many arpeggios build in less time, and the home page is only drawn again when something changes.
- **The AI keys leave the work folder, on Windows.** That folder is in Documents, which OneDrive may be sending to the cloud. The keys move to Windows' local app data by themselves, the first time they are needed. If OneDrive keeps your Documents, the safest is to create new keys and delete the old ones on the provider's site.

### Fixes

- **Security: somebody else's project could run code in RockForge.** A `.rfproj` file made for it put code in a pedal's knob, which ran when you opened that tone. Only numbers get in now, and such a file is refused. Update before importing other people's projects.
- **The NVIDIA card is used.** The command RockForge showed for installing the card's PyTorch changed nothing when the CPU-only build was already there. It is right now, and `start.bat` makes the swap by itself when it finds an NVIDIA card (about 2.5 GB, once). In the `.exe`, use "Reinstall" in the extra components, in Settings → Software.
- **The copy button copies only the command** in Settings → Software; it took the note after it as well, and the command failed.

---

## RockForge 0.13.0 beta 1

### Novidades

- **Backup das músicas para o Google Drive.** Em Definições → Backup escolhes a pasta do Google Drive neste computador (ou do OneDrive, da Dropbox, de outro disco) e o RockForge guarda lá uma cópia de cada música depois de cada construção: a gravação, o ficheiro Guitar Pro, a capa e todas as correções. Num computador novo, ou se perderes a pasta de trabalho, «Restaurar as que faltam» traz tudo de volta. Precisas do programa «Google Drive para computador», que é quem envia os ficheiros. Está desligado até escolheres a pasta.
- **Construir e usar é mais rápido.** Músicas com muitos arpejos constroem-se em menos tempo, e a página inicial só se redesenha quando algo muda.
- **As chaves da IA saem da pasta de trabalho, no Windows.** Essa pasta está em Documentos, que o OneDrive pode estar a enviar para a nuvem. As chaves passam para a pasta de dados local do Windows, sozinhas, na primeira vez que forem precisas. Se tens o OneDrive a guardar os Documentos, o mais seguro é criares chaves novas e apagares as antigas no site do fornecedor.

### Correções

- **Segurança: um projeto de outra pessoa podia correr código no RockForge.** Um ficheiro `.rfproj` preparado para isso punha código no botão de um pedal, que corria ao abrires esse tom. Agora só entram números, e um ficheiro assim é recusado. Atualiza antes de importares projetos de outras pessoas.
- **A placa NVIDIA passa a ser usada.** O comando que o RockForge mostrava para instalar o PyTorch da placa não mudava nada quando a versão só para CPU já lá estava. Está corrigido, e o `start.bat` faz agora a troca sozinho quando encontra uma placa NVIDIA (cerca de 2,5 GB, uma vez). No `.exe`, usa «Reinstalar» nos componentes extra, em Definições → Software.
- **O botão de copiar copia só o comando** em Definições → Software; levava também a nota a seguir, e o comando dava erro.
