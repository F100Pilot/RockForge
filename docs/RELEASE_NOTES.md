## RockForge 0.13.0 beta 2

### Fixes

- **Port 8000 being in use no longer keeps RockForge from opening.** If another program is using it, RockForge opens on the next free port and says which. If a RockForge is already running, its page is opened instead of an error. A second one is never started, since it would spoil the first one's work. This goes for `start.bat` and the `.exe`. The browser keeps the preferences per address, so on another port they may show as new.
- **The standard tones can be edited.** They were missing from the list in "Create / edit tones". They are there now, under "Standard tones": open one, change what you like and, when you save, a copy of your own goes on the tracks that used it. The other tracks do not change, and the original stays available.
- **Sync corrections that cross are pointed out right away.** A notice above the score says the track and the times, with "Show the correction" and "Undo", and "Build" waits until it is solved. Before, you only found out when the build failed.
- **A build that fails no longer deletes your changes.** On the page of the failure, "Back to my changes" opens the previous version with everything you had changed. And the question that offers to recover saved changes now has a "Recover" button; it said "Remove".

---

## RockForge 0.13.0 beta 2

### Correções

- **A porta 8000 ocupada já não impede o RockForge de abrir.** Se outro programa a estiver a usar, o RockForge abre na porta livre seguinte e diz qual. Se já houver um RockForge ligado, abre a página desse em vez de dar erro. Nunca arranca um segundo, que estragaria o trabalho do primeiro. Vale para o `start.bat` e para o `.exe`. O browser guarda as preferências por endereço, por isso noutra porta podem aparecer as de origem.
- **Os tons standard já se podem editar.** Não apareciam na lista de «Criar / editar tons». Agora estão lá, em «Tons standard»: abres um, mudas o que quiseres e, ao guardar, fica uma cópia tua nas pistas que o usavam. As outras pistas não mudam, e o original continua disponível.
- **Correções de sincronização que se cruzam são avisadas logo.** Um aviso por cima da partitura diz a pista e os tempos, com «Ver a correção» e «Desfazer», e «Construir» espera até estar resolvido. Antes só davas por isso quando a construção falhava.
- **Uma construção que falha já não apaga as tuas alterações.** Na página da falha, «Voltar às minhas alterações» abre a versão anterior com tudo o que tinhas mudado. E a pergunta que oferece recuperar alterações guardadas tem agora o botão «Recuperar»; dizia «Remover».
