// 기출 PDF 원본 폴더는 환경 변수 KICE_PDF_ROOT로만 받는다 — 공개 저장소에 개인 드라이브 경로를 기본값으로 두지 않는다(12-02 F206).
module.exports = function pdfRoot() {
  const root = process.env.KICE_PDF_ROOT;
  if (root) return root;
  console.error('KICE_PDF_ROOT에 기출 PDF 원본 폴더(드라이브 공유 폴더를 이 맥에 동기화한 폴더)를 적어 주세요.\n'
    + '예: KICE_PDF_ROOT="$HOME/Library/CloudStorage/<내 드라이브>/…/<공유 폴더>" node tools/kice-convert/run.cjs');
  process.exit(1);
};
