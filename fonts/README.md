# fonts/

網站用的原始字型。建置時 `integrations/font-subset.mjs` 會把它們裁成只含網站實際用到的字，所以實際傳給訪客的檔案很小（中文約 100 多 KB）。

| 檔案 | 內容 | 來源 |
| --- | --- | --- |
| `noto-sans-tc-common.woff2` | Noto Sans TC，可變字重 400–700；Big5 常用字 5401 字＋Big5 符號＋ASCII／Latin-1＋全形與 CJK 標點＋日文假名（AtCoder 的比賽名稱）＋建立時網站用到的字 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/notosanstc) 的 `NotoSansTC[wght].ttf` |
| `jetbrains-mono-latin.woff2` | JetBrains Mono，可變字重 400–700；ASCII、Latin-1、常用標點與箭頭 | [JetBrains/JetBrainsMono](https://github.com/JetBrains/JetBrainsMono) 的 `fonts/variable/JetBrainsMono[wght].ttf` |

授權：SIL Open Font License 1.1（`OFL-NotoSansTC.txt`、`OFL-JetBrainsMono.txt`）。

## 用到常用字以外的字

不在 `noto-sans-tc-common.woff2` 裡的字（少見的罕用字），網站會用訪客電腦上的系統字型顯示那個字。要把它加進來，用 Python 的 fontTools 重新產生（需要上面的原始 ttf）：

```bash
pip install fonttools brotli
python -m fontTools.varLib.instancer "NotoSansTC[wght].ttf" wght=400:700 -o NotoSansTC-400-700.ttf
# chars.txt：原本收錄的字＋要新增的字
pyftsubset NotoSansTC-400-700.ttf --text-file=chars.txt --flavor=woff2 \
  --layout-features='kern,liga,calt,locl,vert,vrt2,palt,halt,ccmp' --name-IDs='*' \
  --output-file=noto-sans-tc-common.woff2
```
