import happy from '../../mascot/mascot_happy.png'
import curious from '../../mascot/mascot_curious.png'
import sleeping from '../../mascot/mascot_sleeping.png'
import annoyed from '../../mascot/mascot_annoyed.png'
import daydream from '../../mascot/mascot_daydream.png'
import excited from '../../mascot/mascot_excited.png'
import winking from '../../mascot/mascot_winking.png'
import cosmetics from '../../mascot/mascot_cosmetics.png'
import cool from '../../mascot/mascot_cool.png'

const baseAlt = 'گربهٔ سفید پینورا با روبان صورتی'

export const MASCOTS = {
  hero: { src: happy, alt: `${baseAlt}، حالت خوشحال و خوش‌آمدگویی` },
  assistant: { src: curious, alt: `${baseAlt}، حالت کنجکاو و دوستانه` },
  emptyCart: { src: sleeping, alt: `${baseAlt}، حالت خواب‌آلوده کنار سبد خرید خالی` },
  empty: { src: annoyed, alt: `${baseAlt}، حالت ناراحت برای نتیجهٔ یافت‌نشده` },
  contact: { src: daydream, alt: `${baseAlt}، حالت خیال‌پردازانه در بخش تماس` },
  loading: { src: cosmetics, alt: `${baseAlt} در کنار وسایل آرایش` },
  about: { src: cosmetics, alt: `${baseAlt} در کنار وسائل آرایش` },
  error: { src: annoyed, alt: `${baseAlt}، حالت ناراحت برای خطا` },
  success: { src: excited, alt: `${baseAlt}، حالت هیجان‌زده برای موفقیت` },
  tracking: { src: winking, alt: `${baseAlt}، حالت چشم‌ک زدن و بازیگوشی` },
  footer: { src: cool, alt: `${baseAlt}، حالت شیک و بااعتمادبه‌نفس` },
}
