// The IntelliSense constant groups: every built-in constant of the interpreter (src/lang/builtins/constants.ts) belongs to
// exactly one group, with its value and a one-line explanation. List Constants offers a group after `=` on an enum-valued
// property and at the constant argument of a built-in (`Param.constants`). A property group may reuse another group's
// constants (`Form.WindowState` takes vbNormal, which is also a file attribute); a value VB6 names nothing for is offered as
// its number with the label the Properties window shows.

import { CANONICAL_NAMES, CONSTANTS } from '../../../lang/builtins';
import type { VBValue } from '../../../lang/values';
import { CONTROL_TYPES } from '../../../model/controls';
import type { ControlType } from '../../../model/types';
import type { Entry } from './types';

export interface ConstantGroup { id: string; info: string; constants: Entry[] }

/** A group of the interpreter's constants: the lines are `Name explanation`, or a pattern with a way to explain each name. */
interface Rule { id: string; info: string; lines?: string; match?: RegExp; explain?: (name: string) => string }

/** `vbKeyLeft` -> `left`, `adLockReadOnly` -> `lock read only`: the name without its prefix, in words. */
const words = (name: string, prefix: RegExp): string =>
  name.replace(prefix, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').toLowerCase();
const generated = (what: string, prefix: RegExp) => (name: string) => `${what}: ${words(name, prefix)}`;

// Every interpreter constant is claimed by the first rule that names it or matches it, so the order below matters.
const RULES: Rule[] = [
  { id: 'msgbox-buttons', info: 'MsgBox Buttons: which buttons, which icon, which button is the default, and how modal the box is', lines: `
vbOKOnly Shows only an OK button
vbOKCancel Shows OK and Cancel buttons
vbAbortRetryIgnore Shows Abort, Retry and Ignore buttons
vbYesNoCancel Shows Yes, No and Cancel buttons
vbYesNo Shows Yes and No buttons
vbRetryCancel Shows Retry and Cancel buttons
vbCritical Shows the Critical Message icon (a red cross)
vbQuestion Shows the Warning Query icon (a question mark)
vbExclamation Shows the Warning Message icon (an exclamation mark)
vbInformation Shows the Information Message icon (an "i")
vbDefaultButton1 The first button is the default
vbDefaultButton2 The second button is the default
vbDefaultButton3 The third button is the default
vbDefaultButton4 The fourth button (Help) is the default
vbApplicationModal The user must answer the box before using this program
vbSystemModal The user must answer the box before using anything in Windows` },
  { id: 'msgbox-results', info: 'What MsgBox gives back: the button the user clicked', lines: `
vbOK The user clicked OK
vbCancel The user clicked Cancel
vbAbort The user clicked Abort
vbRetry The user clicked Retry
vbIgnore The user clicked Ignore
vbYes The user clicked Yes
vbNo The user clicked No` },
  { id: 'text-chars', info: 'Special characters and the empty string', lines: `
vbCrLf A carriage return and a line feed: a new line in text
vbCr A carriage return, Chr(13)
vbLf A line feed, Chr(10)
vbNewLine A new line, the same as vbCrLf
vbTab A tab, Chr(9)
vbNullString The empty string
vbBack A backspace, Chr(8)
vbFormFeed A form feed, Chr(12)
vbVerticalTab A vertical tab, Chr(11)
vbNullChar The character with code 0, Chr(0)` },
  { id: 'file-attributes', info: 'File attributes for Dir, GetAttr and SetAttr; WindowState also uses vbNormal', lines: `
vbNormal A normal file with no special attributes
vbReadOnly A file that can be read but not changed
vbHidden A file that is hidden from normal listings
vbSystem A system file
vbVolume The volume label of a drive
vbDirectory A folder
vbArchive A file changed since the last backup
vbAlias A shortcut or alias (Macintosh only)` },
  { id: 'log-event', info: 'App.LogEvent: the kind of event to write to the log', match: /^vbLogEventType/,
    explain: n => ({ vbLogEventTypeError: 'An error', vbLogEventTypeWarning: 'A warning', vbLogEventTypeInformation: 'An information message' } as Record<string, string>)[n] },
  { id: 'color', info: 'The eight basic colours', lines: `
vbBlack Black
vbRed Red
vbGreen Green
vbYellow Yellow
vbBlue Blue
vbMagenta Magenta (pink-purple)
vbCyan Cyan (light blue-green)
vbWhite White` },
  { id: 'draw-mode', info: 'DrawMode: how a line or shape combines with the colours already on the surface', lines: `
vbBlackness Draws black
vbNotMergePen The inverse of vbMergePen
vbMaskNotPen The colours common to the background and the inverse of the pen
vbNotCopyPen The inverse of the pen colour
vbMaskPenNot The colours common to the pen and the inverse of the background
vbInvert The inverse of the background colour
vbXorPen The colours in the pen or the background, but not both
vbNotMaskPen The inverse of vbMaskPen
vbMaskPen The colours common to the pen and the background
vbNotXorPen The inverse of vbXorPen
vbNop Draws nothing: the output stays as it is
vbMergeNotPen The pen colours plus the inverse of the background
vbCopyPen Draws in the pen colour (the normal setting)
vbMergePenNot The background colours plus the inverse of the pen
vbMergePen The colours of the pen and the background combined
vbWhiteness Draws white` },
  { id: 'draw-style', info: 'DrawStyle: how lines look', lines: `
vbSolid A solid line
vbDash A dashed line
vbDot A dotted line
vbDashDot A line of alternating dashes and dots
vbDashDotDot A line of a dash and two dots, repeated
vbInvisible No line is drawn
vbInsideSolid A solid line drawn inside the edge of a shape` },
  { id: 'fill-style', info: 'FillStyle: the pattern shapes are filled with', lines: `
vbFSSolid Filled with the fill colour
vbFSTransparent Not filled: the shape is see-through
vbHorizontalLine Filled with horizontal lines
vbVerticalLine Filled with vertical lines
vbUpwardDiagonal Filled with diagonal lines going up to the right
vbDownwardDiagonal Filled with diagonal lines going down to the right
vbCross Filled with a grid of crossing lines
vbDiagonalCross Filled with a grid of crossing diagonal lines` },
  { id: 'scale-mode', info: 'ScaleMode: the unit of measure for positions and sizes', lines: `
vbUser The unit comes from ScaleWidth, ScaleHeight, ScaleLeft and ScaleTop
vbTwips Twips: 1440 to the inch (the default)
vbPoints Points: 72 to the inch
vbPixels Pixels: the dots of the screen
vbCharacters Characters: a character is 120 twips wide and 240 high
vbInches Inches
vbMillimeters Millimetres
vbCentimeters Centimetres
vbHimetric Himetric: 1/100 of a millimetre (ScaleX and ScaleY)
vbContainerPosition The units of the container, for the position (ScaleX and ScaleY)
vbContainerSize The units of the container, for the size (ScaleX and ScaleY)` },
  { id: 'paint-picture', info: 'PaintPicture Opcode: how the picture combines with what is already on the target', lines: `
vbSrcCopy Copies the picture as it is
vbSrcPaint Combines the picture with the target, as OR
vbSrcAnd Keeps what the picture and the target have in common, as AND
vbSrcInvert Colours that differ between the picture and the target, as XOR
vbSrcErase Combines the target with the inverse of the picture
vbNotSrcCopy Copies the inverse of the picture
vbNotSrcErase The inverse of combining the picture and the target
vbMergeCopy Combines the picture with the pattern, as AND
vbMergePaint Combines the inverse of the picture with the target, as OR
vbPatCopy Copies the pattern to the target
vbPatPaint Combines the pattern and the inverse of the picture with the target
vbPatInvert Combines the pattern with the target, as XOR
vbDstInvert Inverts the target` },
  { id: 'key-code', info: 'Key codes for KeyDown and KeyUp', match: /^vbKey/,
    explain: n => {
      const t = n.slice(5);
      if (/^[A-Z]$/.test(t)) return `The key code of ${t}`;
      if (/^\d$/.test(t)) return `The key code of the ${t} key`;
      if (/^F\d+$/.test(t)) return `The key code of the ${t} function key`;
      return ({
        Return: 'The Enter key', Escape: 'The Esc key', Space: 'The space bar', Back: 'The Backspace key', Tab: 'The Tab key',
        Left: 'The left arrow key', Up: 'The up arrow key', Right: 'The right arrow key', Down: 'The down arrow key',
        Delete: 'The Delete key', Insert: 'The Insert key', Home: 'The Home key', End: 'The End key', PageUp: 'The Page Up key',
        PageDown: 'The Page Down key', Shift: 'The Shift key', Control: 'The Ctrl key', Menu: 'The Alt (menu) key',
      } as Record<string, string>)[t];
    } },
  { id: 'shift-mask', info: 'Shift: which of Shift, Ctrl and Alt are held down (add them together)', lines: `
vbShiftMask The Shift key is held down
vbCtrlMask The Ctrl key is held down
vbAltMask The Alt key is held down` },
  { id: 'mouse-button', info: 'Button: which mouse button is pressed', lines: `
vbLeftButton The left mouse button
vbRightButton The right mouse button
vbMiddleButton The middle mouse button` },
  { id: 'popup-menu', info: 'PopupMenu Flags: where the menu appears and which buttons it reacts to', lines: `
vbPopupMenuLeftAlign The left edge of the menu is at x
vbPopupMenuCenterAlign The menu is centred on x
vbPopupMenuRightAlign The right edge of the menu is at x
vbPopupMenuLeftButton The menu reacts to the left mouse button only
vbPopupMenuRightButton The menu reacts to either mouse button` },
  { id: 'checkbox-value', info: 'CheckBox Value: whether the box is ticked', lines: `
vbUnchecked The box is not ticked
vbChecked The box is ticked
vbGrayed The box is dimmed, neither ticked nor unticked` },
  { id: 'form-show', info: 'Show Style: whether a form blocks the rest of the program', lines: `
vbModal The user must close the form before using other forms
vbModeless The user can switch to other forms (the default)` },
  { id: 'strconv', info: 'StrConv Conversion: how the text is changed', lines: `
vbUpperCase Converts the text to upper case
vbLowerCase Converts the text to lower case
vbProperCase Makes the first letter of every word upper case
vbWide Converts narrow characters to wide ones
vbNarrow Converts wide characters to narrow ones
vbUnicode Converts the text to Unicode
vbFromUnicode Converts the text from Unicode to the system code page` },
  { id: 'compare', info: 'Compare: whether text comparison cares about upper and lower case', lines: `
vbBinaryCompare Compares exactly: "a" and "A" differ
vbTextCompare Ignores case: "a" and "A" are equal
vbUseCompareOption Uses the setting of Option Compare` },
  { id: 'mouse-pointer', info: 'MousePointer: the shape of the mouse pointer', lines: `
vbDefault The shape the control normally has
vbArrow An arrow
vbCrosshair A crosshair
vbIbeam An I-beam, the text cursor
vbIconPointer A small square inside a square
vbSizePointer A four-headed arrow
vbSizeNESW A double arrow pointing north-east and south-west
vbSizeNS A double arrow pointing north and south
vbSizeNWSE A double arrow pointing north-west and south-east
vbSizeWE A double arrow pointing west and east
vbUpArrow An arrow pointing up
vbHourglass An hourglass: the program is busy
vbNoDrop The no-drop pointer: a drop is not allowed here
vbArrowHourglass An arrow with an hourglass
vbArrowQuestion An arrow with a question mark
vbSizeAll A four-headed arrow, for moving
vbCustom The picture in MouseIcon` },
  { id: 'drag-mode', info: 'DragMode: whether the user drags the control without code', lines: `
vbManual The program starts a drag with Drag (the default)
vbAutomatic A drag starts when the user presses the mouse button` },
  { id: 'drag-action', info: 'Drag: what to do', lines: `
vbBeginDrag Starts dragging the control
vbEndDrag Ends the drag and drops the control` },
  { id: 'drag-state', info: 'DragOver State: where the dragged control is', lines: `
vbEnter The dragged control entered this one
vbLeave The dragged control left this one
vbOver The dragged control is moving over this one` },
  { id: 'ole-drag-mode', info: 'OLEDragMode: whether a drag with OLE starts by itself', lines: `
vbOLEDragManual The program starts the drag in code (the default)
vbOLEDragAutomatic The control starts the drag by itself` },
  { id: 'ole-drop-mode', info: 'OLEDropMode: how the control takes things dropped on it', lines: `
vbOLEDropNone The control takes no drops (the default)
vbOLEDropManual The program handles drops in the OLEDragDrop event
vbOLEDropAutomatic The control handles drops by itself` },
  { id: 'drop-effect', info: 'Effect: what happens when something is dropped', lines: `
vbDropEffectNone Nothing is dropped
vbDropEffectCopy The data is copied to the target
vbDropEffectMove The data is moved to the target
vbDropEffectScroll The target scrolls while dragging` },
  { id: 'tristate', info: 'True, False and "use the default"', lines: `
vbTrue True, the number -1
vbFalse False, the number 0
vbUseDefault Uses the default setting` },
  { id: 'error-base', info: 'The base for your own error numbers', lines: `
vbObjectError Add your own error number to this when raising an error` },
  { id: 'first-week', info: 'FirstWeekOfYear: which week counts as the first of the year', lines: `
vbUseSystem Uses the setting of the computer
vbFirstJan1 The week with January 1 (the default)
vbFirstFourDays The first week with at least four days in the new year
vbFirstFullWeek The first week with seven days in the new year` },
  { id: 'day-of-week', info: 'FirstDayOfWeek and the weekdays', lines: `
vbUseSystemDayOfWeek Uses the setting of the computer
vbSunday Sunday
vbMonday Monday
vbTuesday Tuesday
vbWednesday Wednesday
vbThursday Thursday
vbFriday Friday
vbSaturday Saturday` },
  { id: 'date-format', info: 'FormatDateTime: how the date or time is written', lines: `
vbGeneralDate A date and a time as set in Windows (the default)
vbLongDate A long date, such as Monday, 2 December 2026
vbShortDate A short date, such as 02.12.2026
vbLongTime A long time, with seconds
vbShortTime A short time, in 24-hour form, without seconds` },
  { id: 'vartype', info: 'VarType: the kind of data a Variant holds', lines: `
vbEmpty Empty: nothing has been put in it
vbNull Null: no valid data
vbInteger An Integer
vbLong A Long
vbSingle A Single
vbDouble A Double
vbCurrency A Currency
vbDate A Date
vbString A String
vbObject An object
vbError An error value
vbBoolean A Boolean
vbVariant A Variant (only for arrays of Variants)
vbDataObject A data access object
vbDecimal A Decimal
vbByte A Byte
vbUserDefinedType A user-defined type
vbArray An array: added to the type of its items` },
  { id: 'tvw-relationship', info: 'TreeView Nodes.Add: where the new node goes', lines: `
tvwFirst As the first sibling of the relative node
tvwLast As the last sibling of the relative node
tvwNext Just after the relative node
tvwPrevious Just before the relative node
tvwChild As a child of the relative node` },
  { id: 'tvw-line-style', info: 'TreeView LineStyle', lines: `
tvwTreeLines Lines between the nodes, but not to the root
tvwRootLines Lines between the nodes and to the root` },
  { id: 'lvw-view', info: 'ListView View: how the items are shown', lines: `
lvwIcon Large icons
lvwSmallIcon Small icons
lvwList A list of small icons
lvwReport A table with columns` },
  { id: 'lvw-sort-order', info: 'ListView SortOrder', lines: `
lvwAscending Smallest first, A to Z
lvwDescending Largest first, Z to A` },
  { id: 'lvw-column-alignment', info: 'ListView ColumnHeader Alignment', lines: `
lvwColumnLeft Text is on the left
lvwColumnRight Text is on the right
lvwColumnCenter Text is centred` },
  { id: 'flex-gridlines', info: 'MSFlexGrid GridLines', lines: `
flexGridNone No grid lines
flexGridFlat Flat grid lines
flexGridInset Grid lines that look pressed in
flexGridRaised Grid lines that look raised` },
  { id: 'flex-selection-mode', info: 'MSFlexGrid SelectionMode', lines: `
flexSelectionFree Select any cells
flexSelectionByRow Select whole rows
flexSelectionByColumn Select whole columns` },
  { id: 'flex-alignment', info: 'MSFlexGrid Alignment: where the text sits in a cell', match: /^flexAlign/, explain: generated('Text in the cell', /^flexAlign/) },
  { id: 'common-dialog-flags', info: 'CommonDialog Flags: options for the Open, Save, Color, Font and Print dialogs', match: /^cdl(?!PD|Portrait|Landscape)/, explain: generated('Dialog option', /^cdl/) },
  { id: 'rtf', info: 'RichTextBox: scroll bars, file types, alignment and Find options', match: /^rtf/, explain: generated('RichTextBox', /^rtf/) },
  { id: 'statusbar', info: 'StatusBar and TabStrip: style, text style and panel alignment', match: /^sbr/, explain: generated('StatusBar', /^sbr/) },
  { id: 'sstab', info: 'SSTab Style', match: /^ssStyle/, explain: generated('SSTab style', /^ssStyle/) },
  { id: 'ss-alignment', info: 'SSPanel Alignment: where the caption sits in the panel', match: /^ss/, explain: generated('Caption', /^ss/) },
  { id: 'toolbar', info: 'Toolbar: button style and value, and bar style', match: /^tbr/, explain: generated('Toolbar', /^tbr/) },
  { id: 'align', info: 'Align: which edge of the form a control sticks to', lines: `
vbAlignNone Does not stick to an edge
vbAlignTop Along the top of the form
vbAlignBottom Along the bottom of the form
vbAlignLeft Along the left of the form
vbAlignRight Along the right of the form` },
  { id: 'unload-mode', info: 'QueryUnload UnloadMode: why the form is closing', lines: `
vbFormControlMenu The user chose Close from the form's control menu
vbFormCode An Unload statement in code
vbAppWindows Windows is ending its session
vbAppTaskManager The Windows Task Manager is closing the program
vbFormMDIForm An MDI form is closing its child forms
vbFormOwner The owner form is closing` },
  { id: 'arrange', info: 'MDIForm Arrange: how the child windows are laid out', lines: `
vbCascade Overlapping windows, one behind the other
vbTileHorizontal Windows side by side, in rows
vbTileVertical Windows side by side, in columns
vbArrangeIcons Arranges the icons of minimised windows` },
  { id: 'dtp', info: 'DTPicker Format: how the date or time is shown', match: /^dtp/, explain: generated('DTPicker', /^dtp/) },
  { id: 'monthview-start', info: 'MonthView StartOfWeek: the first day shown in a week', match: /^mvw/, explain: n => `Week starts on ${words(n, /^mvw/)}` },
  { id: 'comct2', info: 'FlatScrollBar, Animation and CoolBar settings (MSCOMCT2.OCX, COMCT332.OCX)', match: /^(cc2|fsb|cbr)/, explain: generated('Setting', /^(cc2|fsb|cbr)/) },
  { id: 'inet', info: 'Inet (Internet Transfer): states, protocols, access types and data types', match: /^ic[A-Z]/, explain: generated('Inet', /^ic/) },
  { id: 'winsock', info: 'Winsock: protocols, states and error numbers', match: /^sck/, explain: generated('Winsock', /^sck/) },
  { id: 'mscomm', info: 'MSComm: events, handshaking, input modes and error numbers', match: /^com/, explain: generated('MSComm', /^com/) },
  { id: 'webbrowser-nav', info: 'WebBrowser Navigate flags', match: /^nav/, explain: generated('Navigate option', /^nav/) },
  { id: 'chart', info: 'MSChart: chart types and axes', match: /^VtCh/, explain: generated('MSChart', /^VtCh/) },
  { id: 'mci', info: 'MMControl: modes, notifications, time formats, orientation and record mode', match: /^mci/, explain: generated('MMControl', /^mci/) },
  { id: 'mediaplayer', info: 'MediaPlayer: play state and ready state', match: /^mp[A-Z]/, explain: generated('MediaPlayer', /^mp/) },
  { id: 'printer', info: 'Printer settings: orientation, paper size, colour, quality and double-sided printing', match: /^(vbPR|cdlPD|cdlPortrait|cdlLandscape)/, explain: generated('Printer', /^(vbPR|cdl)/) },
  { id: 'clipboard-format', info: 'Clipboard formats', match: /^vbCF/, explain: generated('Clipboard format', /^vbCF/) },
  { id: 'data-control', info: 'Data control (DAO): events, recordset types, edit modes and field types', match: /^(vbData|vbBOF|vbEOF|vbRS|db[A-Z])/, explain: generated('Data', /^(vbData|vbBOF|vbEOF|vbRS|db)/) },
  { id: 'ado', info: 'ADO (Adodc, Recordset, Connection): events, cursors, locks, commands and data types', match: /^ad[A-Z]/, explain: generated('ADO', /^ad/) },
  { id: 'scripting-iomode', info: 'FileSystemObject OpenTextFile: how the file is opened', lines: `
ForReading Opens the file for reading only
ForWriting Opens the file for writing; the old contents are replaced
ForAppending Opens the file and writes at the end` },
  { id: 'datagrid', info: 'DataGrid, DataList and DataCombo settings', match: /^(dbg|dbc|dbl)/, explain: generated('Setting', /^(dbg|dbc|dbl)/) },
  // The constants VB6 names for the values of enum-valued properties, that the interpreter lacked
  { id: 'window-state', info: 'WindowState: how the form is shown', lines: `
vbMinimized The form is minimised to an icon
vbMaximized The form fills the screen` },
  { id: 'form-border-style', info: 'Form BorderStyle: the edge of the form and whether it can be resized', lines: `
vbBSNone No border and no title bar
vbFixedSingle A thin border; the size can only be changed with the maximize button
vbSizable A border the user can drag to resize the form (the default)
vbFixedDialog A dialog box border; the size cannot be changed
vbFixedToolWindow A tool window with a small title bar; the size cannot be changed
vbSizableToolWindow A tool window with a small title bar that can be resized` },
  { id: 'shape-border-style', info: 'BorderStyle of a Shape or Line', lines: `
vbTransparent No border line is drawn
vbBSSolid A solid line
vbBSDash A dashed line
vbBSDot A dotted line
vbBSDashDot A line of alternating dashes and dots
vbBSDashDotDot A line of a dash and two dots, repeated
vbBSInsideSolid A solid line inside the edge of the shape` },
  { id: 'back-style', info: 'BackStyle: whether the control hides what is behind it', lines: `
vbOpaque The background is painted and hides what is behind the control` },
  { id: 'startup-position', info: 'StartUpPosition: where the form first appears', lines: `
vbStartUpManual The position set with Left and Top
vbStartUpOwner The centre of the owner form
vbStartUpScreen The centre of the screen
vbStartUpWindowsDefault The position Windows chooses` },
  { id: 'alignment', info: 'Alignment: how the text sits in the control', lines: `
vbLeftJustify Text starts at the left edge
vbRightJustify Text ends at the right edge
vbCenter Text is centred` },
  { id: 'multi-select', info: 'ListBox MultiSelect: whether several items can be selected', lines: `
vbMultiSelectNone Only one item can be selected
vbMultiSelectSimple Clicking an item selects or deselects it
vbMultiSelectExtended Ctrl and Shift click select several items` },
  { id: 'negotiate-position', info: 'Menu NegotiatePosition: whether the menu shows when an OLE object is active', lines: `
vbNegotiateNone The menu is not shown
vbNegotiateLeft The menu is shown at the left of the menu bar
vbNegotiateMiddle The menu is shown in the middle of the menu bar
vbNegotiateRight The menu is shown at the right of the menu bar` },
  { id: 'scroll-bars', info: 'TextBox ScrollBars', lines: `
vbSBNone No scroll bars
vbHorizontal A horizontal scroll bar
vbVertical A vertical scroll bar
vbBoth Both scroll bars` },
  { id: 'shape-kind', info: 'Shape control: the kind of shape', lines: `
vbShapeRectangle A rectangle
vbShapeSquare A square
vbShapeOval An oval
vbShapeCircle A circle
vbShapeRoundedRectangle A rectangle with rounded corners
vbShapeRoundedSquare A square with rounded corners` },
  { id: 'combo-style', info: 'ComboBox Style', lines: `
vbComboDropdown A text box with a drop-down list; the user can type
vbComboSimple A text box with a list that is always open
vbComboDropdownList A drop-down list; the user can only choose` },
  { id: 'button-style', info: 'CommandButton Style', lines: `
vbButtonStandard A normal button with a caption
vbButtonGraphical A button that can show a picture and a colour` },
  { id: 'cc-appearance', info: 'Appearance of the Common Controls', lines: `
ccFlat A flat look
cc3D A three-dimensional look` },
  { id: 'cc-border-style', info: 'BorderStyle of the Common Controls', lines: `
ccNone No border
ccFixedSingle A thin border` },
  { id: 'cc-orientation', info: 'Orientation of the Common Controls', lines: `
ccOrientationHorizontal Left to right
ccOrientationVertical Bottom to top` },
  { id: 'cc-scrolling', info: 'ProgressBar Scrolling: how the bar fills', lines: `
ccScrollingStandard The bar fills in blocks
ccScrollingSmooth The bar fills smoothly` },
  { id: 'slider-tick-style', info: 'Slider TickStyle: where the tick marks are', lines: `
sldBottomRight Tick marks below or to the right
sldTopLeft Tick marks above or to the left
sldBoth Tick marks on both sides
sldNoTicks No tick marks` },
];

/** The text of a constant's value as VB6 shows it: numbers as they are, text as Chr codes. */
function valueText(v: VBValue): string {
  if (typeof v === 'string') return v === '' ? '""' : [...v].map(ch => `Chr(${ch.charCodeAt(0)})`).join(' & ');
  return String(v);
}

const entryOf = (name: string, info: string): Entry => {
  const v = CONSTANTS.get(name.toLowerCase());
  return { name, kind: 'constant', value: v === undefined ? undefined : valueText(v), info };
};

let HOME: Map<string, ConstantGroup> | undefined;
let UNCLAIMED: string[] = [];
let ENTRY_BY_NAME: Map<string, Entry> | undefined;

/** The groups of every interpreter constant, built once; each constant is in the first rule that claims it. */
function home(): Map<string, ConstantGroup> {
  if (HOME) return HOME;
  const groups = new Map<string, ConstantGroup>();
  ENTRY_BY_NAME = new Map();
  const claimed = new Set<string>();
  const add = (g: ConstantGroup, name: string, info: string) => {
    const key = name.toLowerCase();
    if (claimed.has(key) || !CONSTANTS.has(key)) return;
    claimed.add(key);
    const e = entryOf(CANONICAL_NAMES.get(key) ?? name, info);
    g.constants.push(e);
    ENTRY_BY_NAME!.set(key, e);
  };
  const everyName = [...CONSTANTS.keys()].map(k => CANONICAL_NAMES.get(k) ?? k);
  for (const r of RULES) {
    const g: ConstantGroup = { id: r.id, info: r.info, constants: [] };
    groups.set(r.id, g);
    if (r.lines) {
      for (const line of r.lines.trim().split('\n')) {
        const sp = line.indexOf(' ');
        add(g, line.slice(0, sp), line.slice(sp + 1));
      }
    } else if (r.match) {
      for (const n of everyName) if (r.match.test(n) && !claimed.has(n.toLowerCase())) add(g, n, r.explain?.(n) ?? words(n, /^$/));
    }
  }
  UNCLAIMED = everyName.filter(n => !claimed.has(n.toLowerCase()));
  HOME = groups;
  return groups;
}

/** Constants of the interpreter that no group claims (a test makes sure there are none). */
export const unclaimedConstants = (): readonly string[] => { home(); return UNCLAIMED; };

/** The names (lower case) a property takes, for the enum-valued properties whose Properties window labels are not constant names. */
const NAMED_VALUES: Record<string, string> = {
  'Align:0,1,2,3,4': 'vbAlignNone vbAlignTop vbAlignBottom vbAlignLeft vbAlignRight',
  'Align:0,1,2': 'vbAlignNone vbAlignTop vbAlignBottom',
  'Alignment:0,1,2': 'vbLeftJustify vbRightJustify vbCenter',
  'Alignment:0,1': 'vbLeftJustify vbRightJustify',
  'Alignment:0,1,2,3,4,5,6,7,8': 'ssLeftTop ssLeftMiddle ssLeftBottom ssRightTop ssRightMiddle ssRightBottom ssCenterTop ssCenterMiddle ssCenterBottom',
  'BackStyle:0,1': 'vbTransparent vbOpaque',
  'BOFAction:0,1': 'vbBOFActionMoveFirst vbBOFActionBOF',
  'EOFAction:0,1,2': 'vbEOFActionMoveLast vbEOFActionEOF vbEOFActionAddNew',
  'BorderStyle:0,1,2,3,4,5': 'vbBSNone vbFixedSingle vbSizable vbFixedDialog vbFixedToolWindow vbSizableToolWindow',
  'BorderStyle:0,1': 'vbBSNone vbFixedSingle',
  'BorderStyle:0,1,2,3,4,5,6': 'vbTransparent vbBSSolid vbBSDash vbBSDot vbBSDashDot vbBSDashDotDot vbBSInsideSolid',
  'DragMode:0,1': 'vbManual vbAutomatic',
  'DrawMode:1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16': 'vbBlackness vbNotMergePen vbMaskNotPen vbNotCopyPen vbMaskPenNot vbInvert vbXorPen vbNotMaskPen vbMaskPen vbNotXorPen vbNop vbMergeNotPen vbCopyPen vbMergePenNot vbMergePen vbWhiteness',
  'DrawStyle:0,1,2,3,4,5,6': 'vbSolid vbDash vbDot vbDashDot vbDashDotDot vbInvisible vbInsideSolid',
  'FillStyle:0,1,2,3,4,5,6,7': 'vbFSSolid vbFSTransparent vbHorizontalLine vbVerticalLine vbUpwardDiagonal vbDownwardDiagonal vbCross vbDiagonalCross',
  'FirstDay:1,2,3,4,5,6,7': 'vbSunday vbMonday vbTuesday vbWednesday vbThursday vbFriday vbSaturday',
  'MousePointer:0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,99': 'vbDefault vbArrow vbCrosshair vbIbeam vbIconPointer vbSizePointer vbSizeNESW vbSizeNS vbSizeNWSE vbSizeWE vbUpArrow vbHourglass vbNoDrop vbArrowHourglass vbArrowQuestion vbSizeAll vbCustom',
  'MultiSelect:0,1,2': 'vbMultiSelectNone vbMultiSelectSimple vbMultiSelectExtended',
  'NegotiatePosition:0,1,2,3': 'vbNegotiateNone vbNegotiateLeft vbNegotiateMiddle vbNegotiateRight',
  'OLEDragMode:0,1': 'vbOLEDragManual vbOLEDragAutomatic',
  'OLEDropMode:0,1,2': 'vbOLEDropNone vbOLEDropManual vbOLEDropAutomatic',
  'OLEDropMode:0,1': 'vbOLEDropNone vbOLEDropManual',
  'RecordsetType:0,1,2': 'vbRSTypeTable vbRSTypeDynaset vbRSTypeSnapShot',
  'ScaleMode:0,1,2,3,4,5,6,7': 'vbUser vbTwips vbPoints vbPixels vbCharacters vbInches vbMillimeters vbCentimeters',
  'ScrollBars:0,1,2,3': 'vbSBNone vbHorizontal vbVertical vbBoth',
  'Shape:0,1,2,3,4,5': 'vbShapeRectangle vbShapeSquare vbShapeOval vbShapeCircle vbShapeRoundedRectangle vbShapeRoundedSquare',
  'StartUpPosition:0,1,2,3': 'vbStartUpManual vbStartUpOwner vbStartUpScreen vbStartUpWindowsDefault',
  'Value:0,1,2': 'vbUnchecked vbChecked vbGrayed',
  'WindowState:0,1,2': 'vbNormal vbMinimized vbMaximized',
};
/** Style differs from control to control, so these two are named by the control. */
const NAMED_BY_PROP: Record<string, string> = {
  'ComboBox.Style': 'vbComboDropdown vbComboSimple vbComboDropdownList',
  'CommandButton.Style': 'vbButtonStandard vbButtonGraphical',
};

/** A constant two properties share can need its own explanation in each (vbTransparent is a border line and a background). */
const INFO_FOR_PROP: Record<string, Record<string, string>> = {
  'BackStyle:0,1': {
    vbTransparent: 'The background is not painted; what is behind the control shows through',
    vbOpaque: 'The background is painted and hides what is behind the control',
  },
  'WindowState:0,1,2': {
    vbNormal: 'The form is shown at its own size, neither minimized nor maximized',
    vbMinimized: 'The form is minimised to an icon',
    vbMaximized: 'The form fills the screen',
  },
};

let BY_PROP: Map<string, ConstantGroup | undefined> | undefined;
let BY_ID: Map<string, ConstantGroup> | undefined;

/** `1 - Maximized` -> `Maximized`; labels without a number stay as they are. */
const plainLabel = (label: string) => label.replace(/^-?\d+ - /, '');

/** The group of one enum-valued property: VB6's names when they all exist, else the numbers with their labels. */
function propertyGroup(type: ControlType, prop: string, enumValues: { value: number; label: string }[]): ConstantGroup {
  const h = home();
  const values = enumValues.map(e => e.value);
  let names: string[] | undefined;
  // Most labels of the Properties window are the constant's own name (`2 - adLockPessimistic`); otherwise VB6's names are looked up
  const fromLabels = enumValues.map(e => plainLabel(e.label));
  if (fromLabels.every(n => CONSTANTS.has(n.toLowerCase()))) names = fromLabels;
  else {
    const named = NAMED_BY_PROP[`${type}.${prop}`] ?? NAMED_VALUES[`${prop}:${values.join(',')}`];
    if (named) names = named.split(' ');
  }
  const entries = names && names.every((n, i) => CONSTANTS.get(n.toLowerCase()) === values[i])
    ? names.map(n => ENTRY_BY_NAME!.get(n.toLowerCase())!)
    : enumValues.map(e => ({ name: String(e.value), kind: 'constant' as const, value: String(e.value), info: plainLabel(e.label) }));
  const own = INFO_FOR_PROP[`${prop}:${values.join(',')}`];
  if (own && entries.every(e => e.name in own)) {
    return { id: `prop:${type}.${prop}`, info: `${prop} of a ${type}`, constants: entries.map(e => ({ ...e, info: own[e.name] })) };
  }
  // A group the property shares with a whole group of the interpreter's constants is that group
  for (const g of h.values()) {
    if (g.constants.length === entries.length && g.constants.every((c, i) => c === entries[i])) return g;
  }
  return { id: `prop:${type}.${prop}`, info: `${prop} of a ${type}`, constants: entries };
}

function build() {
  if (BY_PROP) return;
  const h = home();
  BY_ID = new Map(h);
  BY_PROP = new Map();
  for (const [type, def] of Object.entries(CONTROL_TYPES)) {
    for (const p of def.props) {
      if (!p.enumValues) continue;
      const g = propertyGroup(type as ControlType, p.name, p.enumValues);
      BY_ID.set(g.id, g);
      BY_PROP.set(`${type}.${p.name}`.toLowerCase(), g);
    }
  }
}

/** A group by id: one of the interpreter's constant groups (`msgbox-buttons`), or a property's own (`prop:Form.WindowState`). */
export function constantGroup(id: string): ConstantGroup | undefined { build(); return BY_ID!.get(id); }

/** The id of the group of an enum-valued property (`Form`, `WindowState` -> `prop:Form.WindowState`), if it has enum values. */
export function constantGroupOfProperty(type: ControlType, prop: string): string | undefined {
  build();
  return BY_PROP!.get(`${type}.${prop}`.toLowerCase())?.id;
}

/** Every constant of the interpreter, once, in group order. */
export function allConstants(): readonly Entry[] {
  const h = home();
  return [...h.values()].flatMap(g => g.constants);
}

/** The ids of the interpreter's own groups, not the property groups. */
export const homeGroupIds = (): string[] => [...home().keys()];
