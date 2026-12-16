// The title row: logo, a name and the version. The logo is SVG markup (drawn by `Svg`) or a PNG
// (`{ png }`, drawn by `Image`). The desktop has `Svg` only and the terminal has `Image` only.
// Same look as the Sencha companion's header.
export function Header({ Box, Text, Svg, Image, logo, name, version }: { Box: any; Text: any; Svg?: any; Image?: any; logo: string | { png: string }; name: string; version: string }) {
  const mark = typeof logo === 'string'
    ? (Svg && logo !== '' ? <Svg source={logo} width={15} height={15} alt="Files" /> : null)
    : (Image && logo.png !== '' ? <Image source={logo} columns={2} rows={1} alt="Files" /> : null)
  return (
    <Box flexDirection="row">
      {mark}
      <Box marginLeft={1}><Text color="yellow" italic>{name}</Text></Box>
      <Box marginLeft={1}><Text color="cyan" italic>{version}</Text></Box>
    </Box>
  )
}
