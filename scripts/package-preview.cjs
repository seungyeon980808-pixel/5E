// 날짜가 붙는 검수판은 설치 경로와 사용자 프로필을 정식판과 분리한다.
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const [target,date,output]=process.argv.slice(2);
const targets={win:['--win','nsis','--x64'],arm64:['--mac','dmg','--arm64'],x64:['--mac','dmg','--x64']};
if(!Object.hasOwn(targets,target)||!/^20\d{6}$/.test(date)||!output)throw Error('대상(win, arm64, x64)과 날짜(YYYYMMDD), 저장 폴더를 지정하세요.');
const root=path.resolve(__dirname,'..');
const version=require('../package.json').version+'-preview.'+date;
const args=[...targets[target],'--publish','never',
  '-c.directories.output='+path.resolve(output),'-c.appId=com.5e.editor.preview',
  '-c.productName=5E Preview','-c.extraMetadata.name=5e-desktop-preview',
  '-c.extraMetadata.version='+version,
  '-c.win.artifactName=5E-'+version+'-windows-${arch}.${ext}',
  '-c.mac.artifactName=5E-'+version+'-macos-${arch}.${ext}'];
const run=spawnSync(process.execPath,[require.resolve('electron-builder/cli.js'),...args],{cwd:root,stdio:'inherit'});
if(run.error)throw run.error;
process.exitCode=run.status??1;
