import type { EngineInterface, RenderInput } from 'claude-code'
import { versionString, LOGO_SVG, LOGO_PNG } from '../../common'
import { Header } from '../components/header'

export async function buildHeader($: EngineInterface, e: RenderInput, title = '') {
  const { Box, Text, Svg, Image } = $.ui.resolve(e) as { Box: any; Text: any; Svg?: any; Image?: any }
  const surface = e.surface
  const version = await versionString($)
  if (surface === 'terminal') {
    return {
      header: <Header Box={Box} Text={Text} Image={Image} logo={{ png: (await $.fs.read(`${$.plugin.root}/${LOGO_PNG}`, { as: 'bytes' })).base64 }} name="Sencha Hub" version={version} title={title} />,
      rowMarginTop: 0.3,
      rowMarginBottom: 0.3,
    }
  }
  const headerSvg = <Header Box={Box} Text={Text} Svg={Svg} logo={await $.fs.read(`${$.plugin.root}/${LOGO_SVG}`)} name="Sencha Hub" version={version} title={title} />
  if (surface === 'vscode') {
    return { header: headerSvg, rowMarginTop: 0.2, rowMarginBottom: 0.2 }
  }
  return { header: headerSvg, rowMarginTop: 0.8, rowMarginBottom: 0.8 }
}
