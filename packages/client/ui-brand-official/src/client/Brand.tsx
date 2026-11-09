import type { SidebarBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { HeroBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import zhihuaLogo from './assets/zhihua.png'

const LOGO_ASPECT_RATIO = 354 / 174

type BrandMarkProps = SidebarBrandMarkOwnerProps | HeroBrandMarkOwnerProps

/**
 * Render the deployment mark with the presentation requested by its host surface.
 * @param props - Host-supplied mark presentation.
 * @returns the deployment logo.
 */
export function OfficialBrandMark({ size, ...props }: BrandMarkProps) {
  const className = 'className' in props ? props.className : undefined
  return (
    <img
      src={zhihuaLogo}
      width={size * LOGO_ASPECT_RATIO}
      height={size}
      className={className}
      alt=""
      aria-hidden="true"
    />
  )
}

/**
 * Render the deployment name independently from its slotted mark.
 * @returns the deployment name.
 */
export function OfficialBrandName() {
  return <span>和邦知化AI</span>
}
