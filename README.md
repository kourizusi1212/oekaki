# おえかきパーティ 🎨
描いて当てるしりとり / 絵と言葉の伝言ゲーム（2〜6人・ルームコード制）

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
- **描いて当てるしりとり**: 指定の文字から始まるものを描く → 他の全員がヒントなしで絵だけを見て言葉を当てる → 描いた言葉の最後の文字から次の絵へ…。得点は、描いた人=正解した人数×1pt／当てた人=1pt／全員正解なら全員に2pt。
- **絵と言葉の伝言ゲーム**: お題を書く → 絵にする → 言葉にする → また絵にする…。最後にノートを順番に公開！
