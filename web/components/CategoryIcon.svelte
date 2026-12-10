<script>
    import { ShoppingCart, Utensils, Fuel, House, HeartPulse, Repeat2, ShoppingBag, Gamepad2, GraduationCap, Landmark,
        Tag, Dumbbell, PawPrint, Shirt, Bus, Wifi, Smartphone, Stethoscope, Car, Zap, CircleDollarSign } from '@lucide/svelte';

    let { name = '', color = '#8e8e93', size = 18, class: className = '' } = $props();
    const iconFor = (value) => {
        const text = value.toLocaleLowerCase('es');
        if (/supermercado|alimento|comida/.test(text)) return ShoppingCart;
        if (/restaurante|delivery/.test(text)) return Utensils;
        if (/gasolina|combustible/.test(text)) return Fuel;
        if (/transporte|bus|metro/.test(text)) return Bus;
        if (/servicio|casa|hogar|alquiler/.test(text)) return House;
        if (/salud|médic|medic|farmacia/.test(text)) return Stethoscope;
        if (/suscrip/.test(text)) return Repeat2;
        if (/entretenimiento|juego/.test(text)) return Gamepad2;
        if (/educación|educacion|curso|universidad/.test(text)) return GraduationCap;
        if (/banco|comisión|comision/.test(text)) return Landmark;
        if (/gimnasio|ejercicio/.test(text)) return Dumbbell;
        if (/mascota/.test(text)) return PawPrint;
        if (/ropa|vestido/.test(text)) return Shirt;
        if (/internet|wifi/.test(text)) return Wifi;
        if (/teléfono|telefono|móvil|movil/.test(text)) return Smartphone;
        if (/auto|carro|vehículo|vehiculo/.test(text)) return Car;
        if (/electricidad|luz/.test(text)) return Zap;
        if (/compra/.test(text)) return ShoppingBag;
        if (/ahorro|inversión|inversion/.test(text)) return CircleDollarSign;
        if (/bienestar/.test(text)) return HeartPulse;
        return Tag;
    };
    let Icon = $derived(iconFor(name));
</script>

<span class="category-icon {className}" style:--category-color={color} aria-hidden="true"><Icon {size} strokeWidth={1.9} /></span>

<style>
    .category-icon { width:34px; height:34px; border-radius:10px; display:grid; place-items:center; flex:none;
        color:var(--category-color); background:color-mix(in srgb,var(--category-color) 14%,transparent); }
</style>
