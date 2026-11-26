# Spellingabout

Sandbox de magia em primeira pessoa numa cidade medieval procedural desenhada a nanquim.
Segure **G**, desenhe uma forma no ar com a mão (tinta preta) ou escolha um gesto, e o feitiço destrói o cenário.

## Rodar

```bash
npm install
npm run dev
```

Abra o endereço que o Vite mostrar. `npm run build` gera a versão estática em `dist/`.

## Controles

| Tecla | Ação |
|---|---|
| WASD / Shift / Espaço | andar / correr / pular |
| F ou Espaço×2 | voar (Espaço sobe, C desce) |
| G (segurar) | grimório: câmera lenta, desenhe com o botão esquerdo ou escolha um gesto e solte G |
| Clique | relança o feitiço selecionado |
| 1–0 / roda do mouse | escolher feitiço |
| R | rebobinar (tudo volta ao lugar) |
| N | novo mundo · Esc: menu (skins, mundo, grimório, ajustes) |

## Formas → feitiços

| Forma | Feitiço |
|---|---|
| linha reta | Corte Espacial: fatia tudo no plano traçado, as partes flutuam e depois desabam |
| ▲ | Bola de Fogo |
| ▽ | Lança de Gelo (perfura) |
| círculo | Singularidade (buraco negro; tamanho do círculo importa) |
| zigue-zague | Relâmpago encadeado |
| quadrado | Monólito conjurado |
| espiral | Parar o Tempo |
| arco "(" | Repulsão |
| V | Chuva de Meteoros |
| Λ | Dobra Espacial (teleporte) |

Gestos da roda: Empurrar, Apontar, Estalar, Dobrar, Punho (impacto sísmico), Erguer, Garra (atração), Pinça (rebobinar).

## Como funciona

- `src/convex.js`: toda peça destrutível é um poliedro convexo; o corte é um corte exato por plano (com tampa), a fratura são cortes aleatórios.
- `src/world.js`: física Rapier, peças estáticas mescladas por chunk (poucos draw calls), ativação de prédios, flutuação, rebobinar.
- `src/citygen.js`: cidade procedural por semente (ruas radiais e anéis, casas enxaimel, muralha, portões, catedral com andaimes, aqueduto, árvores).
- `src/materials.js` + `src/post.js`: luz do three.js redesenhada como hachura em camadas, fachadas, papel, contorno de tinta com "line boil", impact frame, lente do buraco negro, filtro Kuwahara no estilo óleo.
- `src/hand.js`: mão 3D articulada procedural com poses; no grimório a ponta do indicador segue o pincel.
- `src/recognizer.js`: reconhecimento de formas de um traço.
- `src/spells.js`, `src/vfx.js`, `src/audio.js`: feitiços, partículas e áudio posicional.

## Sons

Todos os sons em `public/sfx` foram montados em camadas a partir de gravações reais em domínio público (CC0) do freesound.org. Lista em `public/sfx/CREDITS.md`; para refazer: `python3 tools/fetch_sfx.py sfx_src && python3 tools/build_sfx.py sfx_src public/sfx`.
