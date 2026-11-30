# おえかきパーティ 🎨
お絵描きしりとり / お絵描き伝言ゲーム（2〜6人・ルームコード制）

## ローカル起動
    npm install && npm start   # http://localhost:3000

## GitHub
    git init && git add . && git commit -m "init"
    git branch -M main && git remote add origin <リポジトリURL> && git push -u origin main

## Render
New → Web Service → リポジトリ選択 → Build: `npm install` / Start: `npm start`
（または New → Blueprint で render.yaml を使用）。

注意: ルームはサーバーのメモリ上にあります（インスタンスは1つで運用）。無料プランはスリープ復帰時に部屋が消えます。

## あそびかた
- **お絵描きしりとり**: 指定の文字から始まるものを描く → 次の人が絵を見て言葉を当てる → その最後の文字から次の人が描く…。ピッタリ一致で描いた人・答えた人に+1pt。
- **お絵描き伝言ゲーム**: お題を書く → 絵にする → 言葉にする → また絵にする…。最後にノートを順番に公開！
