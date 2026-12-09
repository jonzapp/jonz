import { BIN_NIGHT, withAlpha, type BinNightScheme, type Look } from '@app/core';
import { createContext, useContext } from 'react';
import { useColorScheme, type TextStyle } from 'react-native';

// Bin Night for React Native: the one theme file. Colours come from @app/core;
// this file only turns them into React Native styles. Never hardcode a colour
// anywhere else in the app.

/**
 * Overpass in the weights the web uses. On iOS and Android each weight is its
 * own font family, so text names the family; `fontWeight` alone would fall
 * back to the system font.
 */
export const FONT = {
  regular: 'Overpass_400Regular',
  bold: 'Overpass_700Bold',
  extrabold: 'Overpass_800ExtraBold',
  black: 'Overpass_900Black',
} as const;

/**
 * The font files, keyed by family, for `useFonts`: the app's own copies of
 * the four weights (assets/fonts), whose middle dot keeps its width so " · "
 * has a space on both sides; the README there says what changed.
 */
export const FONT_FILES = {
  [FONT.regular]: require('../assets/fonts/Overpass_400Regular.ttf'),
  [FONT.bold]: require('../assets/fonts/Overpass_700Bold.ttf'),
  [FONT.extrabold]: require('../assets/fonts/Overpass_800ExtraBold.ttf'),
  [FONT.black]: require('../assets/fonts/Overpass_900Black.ttf'),
};

/** Spacing in points, on the web's 4px grid. */
export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** The smallest a control may be: the web's `min-h-12`, a thumb's width. */
export const TAP = 48;

export const RADIUS = BIN_NIGHT.radius;

/** An icon beside a control's words (a button's tick, a link's chevron). */
export const ICON = 20;

/** The glyph in an icon-only control (close, •••, the sparkles): one size everywhere, in a TAP square. */
export const ICON_ONLY = 22;

/**
 * The narrowest a button in a ButtonRow may be before the row stacks: about
 * "Mark fixed" with its icon. Below it, the buttons go full width, one under
 * another, rather than cut or squeeze their words.
 */
export const BUTTON_MIN = 136;

/** A form's column on a laptop: sign-in, a report, a setting's editor. */
export const FORM_MAX = 520;

/** Width from which the web layout spreads out (Tailwind's `lg`): the rail instead of the tabs. */
export const WIDE = 1024;

/** Below this window width (a small phone) a few controls tighten so their words aren't cut short. */
export const NARROW = 360;

/** The rail's width down the window's left, from WIDE. */
export const RAIL = 232;

/** The rail folded: its places' icons with their names under them, as a phone's tabs are. */
export const RAIL_SLIM = 88;

/** A phone's tab, and a place on the folded rail: its icon in its pill, its name under it. */
export const TAB = 64;

/**
 * The hi-vis pill behind the current place's icon, on a phone's tabs and the
 * folded rail (Material 3's active indicator): PLACE_PILL wide, PILL_TALL
 * tall, never touching the place's name.
 */
export const PLACE_PILL = 56;
/** The same pill beside its name on the open rail, narrower: from Search's box's edge, the icon where it always was. */
export const PLACE_PILL_BESIDE = 48;
/** Either pill's height. */
export const PILL_TALL = 32;

// Focus's layout, in points. A group or card starts GUTTER in from the page's
// edge and its content INSET further in, so everything readable lines up on
// one leading edge (32 on a phone): titles, section labels, rows' leading
// slots, card content.

/** From the page's edge to a group or a card. */
export const GUTTER = 16;
/** From a group's or card's edge to what's in it. */
export const INSET = 16;
/** The title bar's height, under the top safe area. */
export const TITLE_BAR = 52;
/** The shortest row: one line. A row with a meta line comes out at about 64. */
export const ROW_MIN = 56;
/** A row's leading slot: a tick box, an avatar or an icon. */
export const LEADING = 32;
/** From the leading slot to the row's words, and between a row's other parts. */
export const ROW_GAP = 12;
/** An inset group's corners, and the one card's. */
export const GROUP_RADIUS = 10;
/** A sheet's and a dialog's corner. */
export const SHEET_RADIUS = 16;
/** A small mark's corner: a swatch, a grid's cell, a sheet's grabber. */
export const MARK_RADIUS = 2;
/** A kind's tag's corner (`KindTag`): a label's, rounder than a mark's. */
export const TAG_RADIUS = 4;
/** A hair's room: between a row's title and its meta line, and what brings Overpass's capitals down level with what's beside them. */
export const HAIR = 2;
/** A dashed outline's line: a group of things in no section yet (the John list's Johns in no kind). */
export const DASH = 1.5;
/** Between a small mark (a lid, a swatch, a status) and its words. */
export const MARK_GAP = 6;
/** The widest a screen's content gets, on every tab. */
export const CONTENT_MAX = 680;
/** The side panel of a page in two columns: its content, inside a GUTTER each side. */
export const ASIDE = 380;
/** The House tab's width from which its pages open a John's details in a panel down the right: room for the panel and a phone's column. */
export const WORKSPACE_MIN = 960;
/** A panel down the right of House's pages on a laptop (a John's details), as wide as the chat with Jonz. */
export const PANEL = 400;
/**
 * The widest a House page's content runs on a laptop when it fills the room
 * (`Screen` with `fills`): its sections side by side in
 * columns (`Pair`, `Flow`). Past it the room is left at the right.
 */
export const FILL_MAX = 1600;
/**
 * The narrowest column a filled page's sections go into: two on a 1440 laptop, three on a 1920 screen, and two
 * in the main column beside a docked panel on a 1440 laptop (Today's Next up beside the rest of your week).
 */
export const COLUMN_MIN = 352;
/** The narrowest a figure gets in a row of `Figures` before the row goes two to a line, as on a phone. */
export const FIGURE_MIN = 180;
/** Between one section and the next. */
export const SECTION_GAP = 32;
/** The narrowest a page's main column gets beside its side panel: a small phone's width, which its sections are built for. */
const MAIN_MIN = 320;
/**
 * The page's own width from which a page that spreads goes to two columns on
 * a laptop: the side panel (ASIDE inside a GUTTER each side), and beside it a
 * main column of at least MAIN_MIN between a GUTTER and the SECTION_GAP. So
 * the chat with Jonz docked beside a page narrows its main column rather than
 * putting the page in one (780; on a 1440 laptop with the chat, 808).
 */
export const COLUMNS_MIN = ASIDE + 3 * GUTTER + SECTION_GAP + MAIN_MIN;
/** From a section's label to its group. */
export const LABEL_GAP = 8;

/**
 * Under a finger, or the mouse on a laptop: a light wash of ink over a row,
 * a menu's line or a button with no fill of its own.
 */
export function pressTint(colors: BinNightScheme): string {
  return withAlpha(colors.foreground, 0.06);
}

/**
 * Under a finger, or the mouse on a laptop, an icon alone (the bar's back,
 * Help, the sparkles, a Close): no wash behind it, its glyph this much
 * fainter instead, so nothing is filled to stand out (as rows aren't).
 */
export const ICON_PRESS_FADE = 0.45;

/** The focus ring's soft halo round a control, in points. */
const RING_HALO = 3;

/**
 * The one focus ring (docs/style/controls.md, "State and focus"): the
 * control's edge turns `ring` (ink by day, amber after dark), with a soft
 * halo of it round the outside. A text box wears it while you type in it; a
 * button or a row only when the keyboard brought you there (`FocusRings`).
 */
export function focusRing(colors: BinNightScheme): { borderColor: string; boxShadow: string } {
  return { borderColor: colors.ring, boxShadow: `0 0 0 ${RING_HALO}px ${withAlpha(colors.ring, 0.3)}` };
}

/**
 * The soft shadow under whatever floats over the page: a dropped menu, a
 * search's suggestions, a tour's card. Cards and groups stay flat.
 */
export function floatShadow(colors: BinNightScheme, scheme: SchemeName): string {
  return `0 8px 24px ${withAlpha(scheme === 'dark' ? '#000000' : colors.foreground, scheme === 'dark' ? 0.5 : 0.16)}`;
}

/**
 * What dims the page behind a sheet or the command box: the darker of the
 * two inks, faintly, whichever way the theme is.
 */
export function scrim(colors: BinNightScheme, scheme: SchemeName): string {
  return withAlpha(scheme === 'dark' ? colors.background : colors.foreground, 0.5);
}

/**
 * Waiting (docs/style/states.md): nothing shows for the first WAIT_DELAY ms of
 * a read, so a fast one never flashes; once an outline or a busy spinner shows,
 * it stays at least WAIT_MIN ms, so it never blinks. A photo fades in over
 * PHOTO_FADE ms. An outline breathes once every PULSE ms, between full and
 * PULSE_LOW opacity, and holds still when the device asks for reduced motion.
 */
export const WAIT_DELAY = 300;
export const WAIT_MIN = 300;
export const PHOTO_FADE = 200;
export const PULSE = 1600;
export const PULSE_LOW = 0.55;
/**
 * Motion (docs/style/states.md, "Motion"): a panel docked down the right on
 * a laptop (the chat with Jonz, a John) slides in from the window's edge
 * over SLIDE ms, pushing the page over, and a sheet rises over SLIDE ms as
 * the scrim behind it fades in where it is; a menu drops in over DROP ms and a
 * message rises over RISE ms; bars and a progress fill grow into place over
 * GROW ms the first time they show. All of it holds still when the device
 * asks for reduced motion.
 */
export const SLIDE = 200;
export const DROP = 150;
export const RISE = 200;
export const GROW = 450;
/**
 * An outline's bars, as tall as the words they stand for sit on the line: a
 * row's title, its meta line, a section's label, a sentence; and their corner.
 */
export const OUTLINE = { title: 14, meta: 10, label: 12, line: 10, radius: 3 } as const;
/** The search line under a list's search box while a new search reads. */
export const SEARCH_LINE = 3;
/** The opacity of a list's old rows while a new search reads. */
export const DIM = 0.5;

/** Figures that line up in columns: Focus sets every number this way. */
export const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

type SchemeName = 'light' | 'dark';

export interface Theme {
  scheme: SchemeName;
  colors: BinNightScheme;
  type: {
    // Focus's six roles (and the tab label and initials). A screen uses these and never
    // sets a size of its own. Copy is written in sentence case; the caps
    // come from the role.

    /** 28/32 Black caps: once per screen, in the title bar. */
    title: TextStyle;
    /** 22/28 Bold, sentence case: at most once per screen (the next John, "You're up £4.01"). */
    lead: TextStyle;
    /** 15/20 ExtraBold, sentence case: a section's name, three words at most, said as a heading rather than a tag. */
    sectionLabel: TextStyle;
    /** 17 Bold: a row's title, a button's label. */
    rowTitle: TextStyle;
    /** 16/24 Regular: sentences, and a row's trailing value. */
    body: TextStyle;
    /** 14/20 Regular, muted: every subtitle and secondary line. */
    meta: TextStyle;
    /** 12 Bold, sentence case: the tab bar's labels. Colour by state, so none here. */
    tabLabel: TextStyle;
    /** 12/16 ExtraBold caps, a little tracked: an avatar's initials and a count badge's figure. The plate colours it. */
    initials: TextStyle;
    /**
     * 12/16 ExtraBold caps, tracked, muted: the small print of a grid, a
     * calendar's weekdays and a table's column heads. Chips use it in ink or
     * hazard. Never a section's name.
     */
    caps: TextStyle;
    /**
     * 24/26 Black caps: the words on a street-name plate (StreetPlate), the
     * link cards' sign brought indoors. Today's next John, and nothing else.
     */
    plate: TextStyle;

    // Bin Night's older roles, kept for the brand screens (the front door,
    // sign-in, joining) and the pages for a missing link or a screen that
    // failed to draw.

    /** Uppercase Overpass, council-sign heavy. `level` 1 is the page title. */
    heading: (level: 1 | 2 | 3) => TextStyle;
    /** The quieter grey, for running text (the same as `meta`). */
    muted: TextStyle;
  };
}

const HEADING_SIZE = { 1: 40, 2: 24, 3: 18 } as const;

/** The theme for a colour scheme. Anything but "dark" is daylight. */
export function themeFor(scheme: string | null | undefined): Theme {
  const name: SchemeName = scheme === 'dark' ? 'dark' : 'light';
  const colors = BIN_NIGHT[name];
  return {
    scheme: name,
    colors,
    type: {
      title: {
        fontFamily: FONT.black,
        fontSize: 28,
        lineHeight: 32,
        letterSpacing: 0.5,
        textTransform: 'uppercase',
        color: colors.foreground,
        ...TABULAR,
      },
      lead: { fontFamily: FONT.bold, fontSize: 22, lineHeight: 28, color: colors.foreground, ...TABULAR },
      sectionLabel: { fontFamily: FONT.extrabold, fontSize: 15, lineHeight: 20, color: colors.foreground, ...TABULAR },
      rowTitle: { fontFamily: FONT.bold, fontSize: 17, lineHeight: 22, color: colors.foreground, ...TABULAR },
      body: { fontFamily: FONT.regular, fontSize: 16, lineHeight: 24, color: colors.foreground, ...TABULAR },
      meta: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20, color: colors.mutedForeground, ...TABULAR },
      tabLabel: { fontFamily: FONT.bold, fontSize: 12, lineHeight: 16, ...TABULAR },
      initials: {
        fontFamily: FONT.extrabold,
        fontSize: 12,
        lineHeight: 16,
        letterSpacing: 0.5,
        textTransform: 'uppercase',
        ...TABULAR,
      },
      caps: {
        fontFamily: FONT.extrabold,
        fontSize: 12,
        lineHeight: 16,
        letterSpacing: 1,
        textTransform: 'uppercase',
        color: colors.mutedForeground,
        ...TABULAR,
      },
      plate: {
        fontFamily: FONT.black,
        fontSize: 24,
        lineHeight: 26,
        letterSpacing: 0.5,
        textTransform: 'uppercase',
        color: colors.foreground,
        ...TABULAR,
      },
      heading: (level) => ({
        fontFamily: level === 1 ? FONT.black : FONT.extrabold,
        fontSize: HEADING_SIZE[level],
        lineHeight: Math.round(HEADING_SIZE[level] * (level === 1 ? 0.95 : 1.15)),
        letterSpacing: level === 1 ? -0.5 : 0,
        textTransform: 'uppercase',
        color: colors.foreground,
      }),
      muted: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20, color: colors.mutedForeground },
    },
  };
}

/**
 * The look this device chose: day, night, or the system's (the default, as
 * on the web). LookProvider (hooks/look.tsx) holds it; without one, the
 * system decides.
 */
export const LookContext = createContext<Look>('system');

/** The theme for the look this device chose, the system's colour scheme by default. */
export function useTheme(): Theme {
  const system = useColorScheme();
  const look = useContext(LookContext);
  return themeFor(look === 'system' ? system : look);
}
