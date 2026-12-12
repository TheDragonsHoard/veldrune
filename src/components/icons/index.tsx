/*
  App icons, from Phosphor through react-icons (react-icons.github.io), under
  the names the app uses. Every one is wrapped so it takes its size and colour
  from the text around it (see .app-icon in components.css) and stays hidden
  from screen readers, so the button or link around it needs a label.
*/
import type { IconBaseProps, IconType } from 'react-icons';
import {
    PiArrowSquareOut,
    PiArrowsClockwise,
    PiBell,
    PiBookmarkSimple,
    PiCaretDown,
    PiCaretLeft,
    PiCaretRight,
    PiChatCircle,
    PiCheckCircle,
    PiCircle,
    PiCloud,
    PiCloudFog,
    PiCloudLightning,
    PiCloudRain,
    PiCloudSnow,
    PiCloudSun,
    PiEnvelopeSimple,
    PiGearSix,
    PiList,
    PiMagnifyingGlass,
    PiMicrophone,
    PiMoon,
    PiMoonStars,
    PiPhone,
    PiPrinter,
    PiPushPin,
    PiShareNetwork,
    PiSnowflake,
    PiStop,
    PiSun,
    PiUmbrella,
    PiWind,
    PiX,
} from 'react-icons/pi';

/** Phosphor's outline icons, sized to the text and kept out of the a11y tree. */
function appIcon(name: string, Icon: IconType): IconType {
    function AppIcon(props: IconBaseProps) {
        return (
            <Icon
                {...props}
                aria-hidden="true"
                focusable="false"
                className={props.className ? `app-icon ${props.className}` : 'app-icon'}
            />
        );
    }
    AppIcon.displayName = name;
    return AppIcon;
}

export const BellIcon = appIcon('BellIcon', PiBell);
export const BookmarkIcon = appIcon('BookmarkIcon', PiBookmarkSimple);
export const DoneIcon = appIcon('DoneIcon', PiCheckCircle);
export const TodoIcon = appIcon('TodoIcon', PiCircle);
export const ChevronDownIcon = appIcon('ChevronDownIcon', PiCaretDown);
export const ChevronLeftIcon = appIcon('ChevronLeftIcon', PiCaretLeft);
export const ChevronRightIcon = appIcon('ChevronRightIcon', PiCaretRight);
export const ExternalLinkIcon = appIcon('ExternalLinkIcon', PiArrowSquareOut);
export const MenuIcon = appIcon('MenuIcon', PiList);
export const PinIcon = appIcon('PinIcon', PiPushPin);
export const MessageIcon = appIcon('MessageIcon', PiChatCircle);
export const MailIcon = appIcon('MailIcon', PiEnvelopeSimple);
export const RefreshIcon = appIcon('RefreshIcon', PiArrowsClockwise);
export const SearchIcon = appIcon('SearchIcon', PiMagnifyingGlass);
export const SettingsIcon = appIcon('SettingsIcon', PiGearSix);
export const ShareIcon = appIcon('ShareIcon', PiShareNetwork);
export const CloseIcon = appIcon('CloseIcon', PiX);

// Weather on the overview's Today card
export const StormIcon = appIcon('StormIcon', PiCloudLightning);
export const SnowIcon = appIcon('SnowIcon', PiCloudSnow);
export const IceIcon = appIcon('IceIcon', PiSnowflake);
export const RainIcon = appIcon('RainIcon', PiCloudRain);
export const FogIcon = appIcon('FogIcon', PiCloudFog);
export const WindIcon = appIcon('WindIcon', PiWind);
export const CloudIcon = appIcon('CloudIcon', PiCloud);
export const PartlyIcon = appIcon('PartlyIcon', PiCloudSun);
export const PartlyNightIcon = appIcon('PartlyNightIcon', PiMoonStars);
export const SunIcon = appIcon('SunIcon', PiSun);
export const MoonIcon = appIcon('MoonIcon', PiMoon);
export const UmbrellaIcon = appIcon('UmbrellaIcon', PiUmbrella);
export const MicIcon = appIcon('MicIcon', PiMicrophone);
export const StopIcon = appIcon('StopIcon', PiStop);

// Emergency info
export const PhoneIcon = appIcon('PhoneIcon', PiPhone);
export const PrintIcon = appIcon('PrintIcon', PiPrinter);
