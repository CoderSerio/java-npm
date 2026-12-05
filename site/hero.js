// The hero: the J erupts, throws the Java toolchain out of the cup, then the steam rises and pm joins.
// Without JavaScript or with reduced motion the settled mark is shown as is.
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const hero = $('.hero'), content = $('.hero-content'), mark = $('.hero .mark');
  if (!hero || !content || !mark) return;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const jIn = $('#jIn'), j = $('#j'), jShake = $('#jShake');
  const sway = $('#sway'), pG = $('#p'), mG = $('#m'), lava = $('#lava'), wipe = $('#steamWipe');
  const disp = $('#wispDisp'), noise = $('#wispNoise');
  const heat = $('.heat', hero), flash = $('.flash', hero), chipsLayer = $('.chips', hero);
  const canvas = $('canvas.embers', hero), ctx = canvas.getContext('2d');

  // Brand icons: Simple Icons (CC0-1.0), https://simpleicons.org. Near-black brand colours are lifted for the dark stage.
  const ICONS = {
    apachemaven: { color: '#C71A36', d: 'M4.237.001c-.312-.013-.665.072-.828.457-.158.374-.283 1.188-.34 2.276l1.223.591c-.02-.737.007-1.43.076-2.066-.026.299-.056.96.006 2.039.019.342.049.725.088 1.15.002.024.002.047.007.069a45.485 45.485 0 0 0 .309 2.412c.057.368.126.752.195 1.16l-.01.01c.014.01.015.018.014.023l.03.16c.03.162.06.328.093.494l.108.553.056.289a61.72 61.72 0 0 0 .457 2.068c.09.382.186.78.287 1.186.098.386.199.783.309 1.193.096.362.199.735.303 1.117.003.018.012.036.015.055a145.826 145.826 0 0 0 .34 1.185l.049.174c.078.261.158.533.242.805a4.2 4.2 0 0 1-.293-.135l-.19-.654c-.02-.077-.042-.148-.062-.225l-.002-.004-.004-.002c-.087-.3-.17-.607-.257-.916-.023-.087-.044-.173-.069-.263l-.314-1.178c-.1-.381-.194-.765-.29-1.154-.094-.39-.185-.78-.277-1.172-.093-.401-.181-.8-.265-1.203-.085-.396-.161-.798-.24-1.193a50.315 50.315 0 0 1-.211-1.17c-.004-.013-.006-.03-.01-.041l.004-.002c-.057-.386-.116-.77-.174-1.15a60.905 60.905 0 0 1-.154-1.204 27.447 27.447 0 0 1-.172-2.41l-1.22-.59c-.004.074-.01.15-.013.23-.012.294-.02.605-.023.93a45.3 45.3 0 0 0 .006 1.157c.009.37.025.755.045 1.148.02.336.042.675.07 1.022l.002.039.006.004c.003.023.007.05.006.076.033.368.064.739.107 1.115a34.493 34.493 0 0 0 .303 2.125c.01.064.024.131.035.195a23.418 23.418 0 0 0 .547 2.32c.07.237.14.464.21.68.063.182.13.365.194.545.155.422.327.832.512 1.232l.006.004a.318.318 0 0 0 .02.05c.225.485.475.95.755 1.395.01.013.02.033.03.047-.455-.183-1.259-.098-1.253-.097.83.288 1.557.64 2.016 1.175-.183.2-.523.352-.953.477.594.064.924-.039 1.045-.092-.31.26-.483.732-.635 1.24.35-.57.696-.949 1.033-1.094.078.258.162.524.244.788A147.532 147.532 0 0 0 5.157 24a.56.56 0 0 0 .43-.312c.13-.282.83-1.775 1.908-3.875.413 1.303.88 2.679 1.386 4.109a.494.494 0 0 0 .076-.465 103.735 103.735 0 0 1-1.308-3.945c.154-.299.316-.612.484-.932.125.04.255.094.389.155.203.186.352.491.482.84a1.515 1.515 0 0 0-.334-1.098c1.335.258 2.547.09 3.287-.81a3.97 3.97 0 0 0 .192-.258c-.325.304-.682.404-1.313.273.996-.281 1.523-.617 2.035-1.22.12-.145.244-.303.371-.48-.943.722-1.927.822-2.9.493l-.045-.018c.914.02 2.203-.474 3.092-1.189.41-.33.796-.73 1.17-1.21.28-.359.55-.76.82-1.216.234-.393.468-.824.7-1.293a2.83 2.83 0 0 1-.74.137l-.144.008c-.048.002-.093 0-.146.002.885-.198 1.5-.74 1.994-1.447-.24.117-.628.262-1.07.297-.058.006-.12.006-.182.006-.013-.002-.028 0-.047-.002.306-.078.574-.178.81-.309a3.363 3.363 0 0 0 .358-.236c.044-.037.088-.07.13-.106.099-.086.193-.18.28-.287.028-.034.056-.063.08-.098.036-.05.073-.098.104-.146a8.388 8.388 0 0 0 .51-.828c.015-.031.032-.057.046-.088.04-.084.08-.16.11-.227.042-.099.074-.179.092-.238a.515.515 0 0 1-.108.051c-.273.112-.727.187-1.086.201-.004 0-.008 0-.013.004h-.067c.72-.214 1.067-.45 1.422-.818a13.883 13.883 0 0 0 1.154-1.428c.264-.37.505-.738.692-1.072a6.5 6.5 0 0 0 .298-.592c.066-.157.122-.305.172-.45-.466.01-.986.011-1.48 0 .495.01 1.015.007 1.484-.005.5-1.485.063-2.262.063-2.262s-.526-1.212-1.4-.851c-.426.175-1.172.73-2.083 1.56l.514 1.45a17.561 17.561 0 0 1 1.703-1.602c-.257.22-.807.726-1.615 1.644-.256.29-.537.624-.844.997-.017.02-.035.038-.047.06a51.435 51.435 0 0 0-1.666 2.187c-.248.34-.498.704-.765 1.088h-.016c.002.02-.004.028-.01.032l-.101.152c-.104.155-.213.31-.318.47l-.352.534c-.061.09-.124.181-.186.277-.184.282-.367.573-.558.873a97.351 97.351 0 0 0-1.428 2.338 96.866 96.866 0 0 0-1.341 2.343c-.012.017-.02.04-.034.057a197.256 197.256 0 0 0-.668 1.223l-.097.181c-.17.318-.346.642-.52.979 0 .004-.005.008-.006.013-.026.048-.05.093-.072.141-.117.222-.218.424-.45.87a1.352 1.352 0 0 0-.233-.182l.345-.65c.047-.089.096-.177.143-.27l.04-.077.546-1.001.13-.233v-.006l-.001-.006c.169-.31.345-.62.52-.94.051-.087.102-.173.153-.265.224-.395.454-.794.684-1.197a91.685 91.685 0 0 1 2.135-3.504c.247-.386.503-.77.754-1.152.092-.138.182-.272.279-.41a72.9 72.9 0 0 1 .48-.701c.007-.012.019-.024.026-.037h.006c.26-.356.517-.713.773-1.065.278-.373.554-.735.83-1.09a31.075 31.075 0 0 1 1.777-2.075l-.515-1.446c-.06.057-.126.116-.192.178a32.37 32.37 0 0 0-.758.729c-.295.294-.597.606-.912.935a46.032 46.032 0 0 0-1.632 1.838l-.03.033.002.008c-.017.02-.033.044-.054.064-.266.323-.538.649-.801.985a39.105 39.105 0 0 0-1.445 1.95c-.043.06-.085.126-.127.186a26.458 26.458 0 0 0-1.403 2.303c-.13.247-.256.485-.37.715-.096.195-.187.395-.278.591-.21.463-.398.93-.566 1.399l.002.006a.36.36 0 0 0-.026.058c-.108.303-.203.608-.29.914-.14.174-.302.325-.483.46a3.505 3.505 0 0 0-.131-.153 5.148 5.148 0 0 0 .824-2.211 6.4 6.4 0 0 0-.016-1.488c-.046-.4-.126-.82-.238-1.274-.097-.393-.217-.81-.363-1.248-.091.185-.22.367-.379.545l-.086.094c-.029.032-.06.06-.092.094.434-.674.486-1.397.358-2.148a2.722 2.722 0 0 1-.49.85c-.033.038-.072.077-.11.116-.01.007-.019.018-.033.028.144-.24.25-.467.318-.698a1.29 1.29 0 0 0 .04-.146 2.85 2.85 0 0 0 .038-.225l.018-.146a2.11 2.11 0 0 0-.002-.354c-.003-.04-.004-.076-.01-.113-.01-.055-.016-.105-.027-.154a7.416 7.416 0 0 0-.193-.84c-.01-.028-.015-.056-.026-.084-.027-.079-.048-.149-.072-.209a2.1 2.1 0 0 0-.09-.209.455.455 0 0 1-.035.1c-.102.24-.34.57-.557.8-.003.003-.007.005-.007.01l-.04.043c.318-.58.39-.946.385-1.398a12.274 12.274 0 0 0-.16-1.615 10.68 10.68 0 0 0-.232-1.104 5.853 5.853 0 0 0-.18-.558 6.337 6.337 0 0 0-.172-.391 26.18 26.18 0 0 0 .002-.004C5.576.341 4.82.124 4.82.124s-.27-.11-.582-.123zm3.38 15.783l.032.082v.002c-.06.033-.116.067-.178.097-.012.004-.024.012-.039.018a2.41 2.41 0 0 0 .186-.2zm-.603 1.626c.13.136.25.242.354.32l.07.227a1.866 1.866 0 0 0-.246.053l-.03-.098c-.024-.084-.048-.17-.076-.257l-.021-.073zm.26.875a2.34 2.34 0 0 1 .271.01l.07.229a.778.778 0 0 1 .247-.004l-.326.627a127.643 127.643 0 0 1-.262-.862z' },
    apachetomcat: { color: '#F8DC75', d: 'M12.66 3.494c-.377.637-.544 2.114-.502 3.162l-.005.004c.036.946.165 1.816.372 2.615-3.096.767-6.466 2.795-8.352 4.754-.882-1.19-1.232-2.168-1.336-2.908-.131-.936.092-1.794.646-2.482.867-1.077 2.098-1.153 3.365-.94-.025.2.001.391.081.51.335.494 2.135.668 3.21.189-.793-1.112-2.4-1.654-2.844-1.437a.762.762 0 00-.335.359c-.438-.078-.873-.137-1.19-.134-1.117.008-1.971.398-2.61 1.193-.628.78-.882 1.747-.734 2.8.14.996.633 2.055 1.46 3.154-.138.147-.27.293-.398.436C1.473 17.023 0 19.44 0 19.842v.207h2.658l-.046-.246c-.15-.793.15-1.785.763-2.526.386-.465 1.024-.996 2.027-1.241.891.87 2.027 1.794 3.291 2.685h1.976v-.208a.678.678 0 00-.327-.577c-.312-.204-.794-.232-1.237-.081-.421-.47-.658-1.098-.709-1.877 4.287.38 8.388 2.11 13.015 4.528h2.546l.033-.167c.048-.237-.082-.556-.346-.851-.456-.51-1.349-.752-2.095-.734-.514-.612-3.342-3.591-3.507-3.765a9.626 9.626 0 002.673-2.847h1.388v-.298H20.89a9.81 9.81 0 00.223-.419h.989v-.299h-.845c.628-1.359.975-2.918.942-4.625l.003.002c-.002-.468-.147-2.445-.415-2.989-.726.276-2.047 1.17-2.346 2.084a14.557 14.557 0 00-4.463.056c-.237-.984-1.423-1.736-2.318-2.16zm.164.577c.211 1.148.593 1.869 1.42 2.223.734-.21 1.58-.34 2.448-.388l.717 1.571.46-1.585c.876.029 1.736.142 2.485.349.762-.554 1.057-1.4 1.218-2.138.202.86.178 2.717.18 2.717a9.883 9.883 0 01-.158 1.988l-.824.35.726.11a9.19 9.19 0 01-.198.714l-.703.205.56.201c-.094.253-.2.5-.314.738h-1.16v.299h1.008a8.788 8.788 0 01-.238.419h-.77v.298h.583a8.634 8.634 0 01-2.921 2.748c-1.334-.664-2.341-1.634-3.079-2.748h.446v-.298h-.636a9.195 9.195 0 01-.236-.419h.872v-.299h-1.026a10.12 10.12 0 01-.46-1.094l.522-.147-.659-.263c-.066-.215-.127-.43-.18-.646l1.015-.069-1.16-.615c-.282-1.563-.225-3.08.062-4.221zm2.946 2.97c-.89 0-1.24.909-1.255.948l.252.094c.012-.033.302-.773 1.003-.773.154 0 .262.062.34.195.182.314.152.933 0 1.58h-1.227v.269h1.159a5.679 5.679 0 01-.496 1.225l-.064.112 1.537.967-.865.57.148.224.967-.637 1.043.681.143-.228-.967-.598 1.518-.986v-.001c-.318-.47-.42-.872-.286-1.329h.108l1.167-.001.002-.268h-1.175c.216-.51.52-.968 1.602-.968v-.27c-.999 0-1.596.397-1.883 1.238h-2.154c.15-.672.177-1.333-.046-1.715a.63.63 0 00-.57-.33zm.55 2.313h2.126c-.095.304-.057.763.178 1.157h-2.737c.166-.334.32-.74.433-1.157zm-3.683.321c.155.515.344.997.562 1.451h-.91v.299h1.06c.075.142.153.282.233.419H12.29v.298h1.478c.91 1.416 2.14 2.499 3.534 3.318a9.45 9.45 0 00.456-.28l.362.39-.61.938 1.04-.474.606.652-1.019.776 1.403-.363 1.905 2.05.16-.014c1.007-.086 1.58.46 1.73.63.112.124.179.237.215.326h-2.036c-4.67-2.437-8.771-4.155-13.127-4.53.01-.607.117-1.293.324-2.058l-.4-.108c-.213.786-.325 1.497-.338 2.134-.454-.03-.91-.046-1.371-.046-.391 0-.747.036-1.072.1a14.771 14.771 0 01-1.09-1.21c.546-.57 1.19-1.123 1.893-1.643l.967.668-.316-1.128c.297-.2.603-.394.914-.58l1.434.73-.673-1.162c.198-.106.398-.21.598-.31l2.007 1.346-.66-1.952a15.32 15.32 0 012.034-.667zm3.492 1.105h2.22l-1.084.715zM4.153 14.675c.273.337.577.678.91 1.021a4.104 4.104 0 00-2.007 1.316c-.629.76-.962 1.762-.886 2.622H.495c.337-.728 1.677-2.833 3.658-4.959z' },
    eclipseadoptium: { color: '#FF1464', d: 'm11.98 14.013-2.632 5.729 6.813 3.058c-1.55-2.754-2.82-5.852-4.18-8.787Zm11.033 4.645L16.277 4.064a3.952 3.952 0 0 1-.387 1.471l-3.6 7.82 3.871 8.361a3.76 3.76 0 0 0 3.445 2.245 3.734 3.734 0 0 0 3.755-3.755c0-.542-.155-1.045-.348-1.548zM15.735 3.755A3.734 3.734 0 0 0 11.982 0C10.51 0 9.27.852 8.65 2.052 6.119 7.582 3.544 13.127.988 18.658c-.232.464-.348 1.006-.348 1.587A3.734 3.734 0 0 0 4.394 24a3.76 3.76 0 0 0 3.445-2.245l7.587-16.413c.193-.503.31-1.045.31-1.587z' },
    junit5: { color: '#25A162', d: 'M11.886 9.769c1.647 0 2.95.436 3.912 1.307.961.872 1.442 2.06 1.442 3.566 0 1.744-.548 3.107-1.643 4.09-1.088.977-2.638 1.465-4.65 1.465-1.826 0-3.26-.294-4.303-.883v-2.38a7.89 7.89 0 002.079.793c.782.186 1.509.28 2.18.28 1.184 0 2.086-.265 2.704-.794.619-.53.928-1.304.928-2.325 0-1.952-1.245-2.929-3.733-2.929-.35 0-.783.038-1.297.112-.514.067-.965.145-1.352.235l-1.174-.693.626-7.98H16.1v2.335H9.919l-.37 4.046c.262-.044.578-.096.95-.156.38-.06.843-.09 1.387-.09zM12 0C5.373 0 0 5.373 0 12a11.998 11.998 0 006.65 10.738v-3.675h.138c.01.004 4.86 2.466 8.021 0 3.163-2.468 1.62-5.785 1.08-6.557-.54-.771-3.317-2.083-5.708-1.851-2.391.231-2.391.308-2.391.308l.617-7.096 7.687-.074V.744A12 12 0 0011.999 0zm4.095.744V3.793l-7.688.074-.617 7.096s0-.077 2.391-.308c2.392-.232 5.169 1.08 5.708 1.851.54.772 2.083 4.089-1.08 6.557-3.16 2.467-8.013.004-8.02 0h-.14v3.675A12 12 0 0012 24c6.628 0 12-5.373 12-12A12.007 12.007 0 0016.35.83c-.085-.03-.17-.059-.255-.086zM6.299 22.556z' },
    openjdk: { color: '#ece7dd', d: 'M11.915 0 11.7.215C9.515 2.4 7.47 6.39 6.046 10.483c-1.064 1.024-3.633 2.81-3.711 3.551-.093.87 1.746 2.611 1.55 3.235-.198.625-1.304 1.408-1.014 1.939.1.188.823.011 1.277-.491a13.389 13.389 0 0 0-.017 2.14c.076.906.27 1.668.643 2.232.372.563.956.911 1.667.911.397 0 .727-.114 1.024-.264.298-.149.571-.33.91-.5.68-.34 1.634-.666 3.53-.604 1.903.062 2.872.39 3.559.704.687.314 1.15.664 1.925.664.767 0 1.395-.336 1.807-.9.412-.563.631-1.33.72-2.24.06-.623.055-1.32 0-2.066.454.45 1.117.604 1.213.424.29-.53-.816-1.314-1.013-1.937-.198-.624 1.642-2.366 1.549-3.236-.08-.748-2.707-2.568-3.748-3.586C16.428 6.374 14.308 2.394 12.13.215zm.175 6.038a2.95 2.95 0 0 1 2.943 2.942 2.95 2.95 0 0 1-2.943 2.943A2.95 2.95 0 0 1 9.148 8.98a2.95 2.95 0 0 1 2.942-2.942zM8.685 7.983a3.515 3.515 0 0 0-.145.997c0 1.951 1.6 3.55 3.55 3.55 1.95 0 3.55-1.598 3.55-3.55 0-.329-.046-.648-.132-.951.334.095.64.208.915.336a42.699 42.699 0 0 1 2.042 5.829c.678 2.545 1.01 4.92.846 6.607-.082.844-.29 1.51-.606 1.94-.315.431-.713.651-1.315.651-.593 0-.932-.27-1.673-.61-.741-.338-1.825-.694-3.792-.758-1.974-.064-3.073.293-3.821.669-.375.188-.659.373-.911.5s-.466.2-.752.2c-.53 0-.876-.209-1.16-.64-.285-.43-.474-1.101-.545-1.948-.141-1.693.176-4.069.823-6.614a43.155 43.155 0 0 1 1.934-5.783c.348-.167.749-.31 1.192-.425zm-3.382 4.362a.216.216 0 0 1 .13.031c-.166.56-.323 1.116-.463 1.665a33.849 33.849 0 0 0-.547 2.555 3.9 3.9 0 0 0-.2-.39c-.58-1.012-.914-1.642-1.16-2.08.315-.24 1.679-1.755 2.24-1.781zm13.394.01c.562.027 1.926 1.543 2.24 1.783-.246.438-.58 1.068-1.16 2.08a4.428 4.428 0 0 0-.163.309 32.354 32.354 0 0 0-.562-2.49 40.579 40.579 0 0 0-.482-1.652.216.216 0 0 1 .127-.03z' },
    sonatype: { color: '#ece7dd', d: 'M2.4568 20.5995c0 .5118-.4275.9032-1.2103.9032-.4938 0-.9454-.1565-1.2465-.4516l.289-.4577c.2048.2109.6082.4095.9876.4095.3794 0 .572-.1385.572-.3553 0-.2528-.307-.3432-.6624-.4215-.4997-.1083-1.0959-.2408-1.0959-.8912 0-.4756.4095-.8851 1.1441-.8851.4938 0 .8672.1745 1.1321.4095l-.265.4455c-.1745-.1987-.4998-.3492-.861-.3492-.3313 0-.542.1204-.542.3251 0 .2228.289.301.6323.3794.5058.1084 1.126.253 1.126.9394zm3.3115-.6263c0 .8371-.566 1.5295-1.4994 1.5295-.9214 0-1.4934-.6924-1.4934-1.5295 0-.831.572-1.5235 1.4934-1.5235.9334 0 1.4994.6926 1.4994 1.5235zm-.6564 0c0-.5118-.3011-.9634-.843-.9634-.536 0-.837.4516-.837.9634 0 .5179.301.9695.837.9695.5419 0 .843-.4516.843-.9695zm2.8117-1.5234c-.4577 0-.831.2408-1.0236.4696v-.3974h-.6323v2.9085H6.9v-2.0294c.1445-.1986.4215-.3913.7467-.3913.3553 0 .584.1505.584.6021v1.8186h.6323v-2.0474c0-.5962-.313-.9333-.9394-.9333zm4.0744 1.0537v1.927h-.6323v-.3132c-.2168.247-.554.3855-.9393.3855-.4757 0-1.0117-.3192-1.0117-.9635 0-.6685.536-.9454 1.0117-.9454.3913 0 .7286.1264.9393.3733v-.4336c0-.3371-.2769-.5419-.6804-.5419-.3251 0-.6082.1204-.861.3673l-.259-.4396c.3372-.3192.7587-.4697 1.2224-.4697.6443 0 1.2103.271 1.2103 1.0538zm-.6323.825c-.1444-.1987-.4154-.3011-.6924-.3011-.3553 0-.6203.2048-.6203.524 0 .313.265.5178.6203.5178.277 0 .548-.1024.6924-.3011v-.4395zm2.487.6142c-.1806 0-.277-.1445-.277-.3432V19.076h.5902v-.554h-.5902v-.7949h-.6322v.7949h-.4817v.554h.4817v1.68c0 .4817.259.7468.7467.7468.295 0 .4817-.0783.5961-.1867l-.1505-.4757c-.0482.0541-.1626.1023-.283.1023zm2.1175-.2409-.8491-2.1798h-.6744l1.1923 2.9446-.1445.3313c-.0843.1926-.2169.2528-.4155.2528-.0722 0-.1746-.018-.241-.0481l-.0962.566c.0903.0241.265.0422.3552.0422.4517-.006.801-.1626.9997-.6564l1.403-3.4324h-.6804l-.849 2.1798zm4.6887-.7286c0 .9575-.536 1.5295-1.2887 1.5295-.3674 0-.6986-.1626-.9334-.4757v1.5115h-.6323V18.522h.6323v.3974c.2168-.289.554-.4697.9334-.4697.7527 0 1.2887.566 1.2887 1.5235zm-.6565 0c0-.56-.3191-.9634-.819-.9634-.295 0-.608.1746-.7466.3913v1.1502c.1385.2108.4516.3914.7467.3914.4998 0 .819-.4034.819-.9695zM24 20.184h-2.2462c.0483.4396.3794.8009.9274.8009.283 0 .6203-.1144.825-.3192l.289.4155c-.289.277-.7165.4215-1.1802.4215-.8732 0-1.5234-.6081-1.5234-1.5295 0-.843.6141-1.5234 1.4752-1.5234.8732 0 1.4332.6684 1.4332 1.5836v.1506zm-.6142-.4457c-.012-.3432-.247-.7707-.819-.7707-.542 0-.7888.4155-.819.7707h1.638zm-5.4338-8.0399L12 15.1348l-5.952-3.4364V4.8256L12 1.3892l5.952 3.4364v6.8728zm-1.7072-5.8871L12 3.3607 7.7553 5.8113v4.9014L12 13.1635l4.2448-2.4506V5.8112z' },
    spring: { color: '#6DB33F', d: 'M21.8537 1.4158a10.4504 10.4504 0 0 1-1.284 2.2471A11.9666 11.9666 0 1 0 3.8518 20.7757l.4445.3951a11.9543 11.9543 0 0 0 19.6316-8.2971c.3457-3.0126-.568-6.8649-2.0743-11.458zM5.5805 20.8745a1.0174 1.0174 0 1 1-.1482-1.4323 1.0396 1.0396 0 0 1 .1482 1.4323zm16.1991-3.5806c-2.9385 3.9263-9.2601 2.5928-13.2852 2.7904 0 0-.7161.0494-1.4323.1481 0 0 .2717-.1234.6174-.2469 2.8398-.9877 4.1732-1.1853 5.9018-2.0743 3.2349-1.6545 6.4698-5.2844 7.1118-9.0379-1.2347 3.6053-4.9881 6.7167-8.3959 7.9761-2.3459.8643-6.5685 1.7039-6.5685 1.7039l-.1729-.0988c-2.8645-1.4076-2.9632-7.6304 2.2718-9.6306 2.2966-.889 4.4696-.395 6.9637-.9877 2.6422-.6174 5.7043-2.5929 6.939-5.1857 1.3828 4.1732 3.062 10.643.0493 14.6434z' },
    springboot: { color: '#6DB33F', d: 'm23.693 10.7058-4.73-8.1844c-.4094-.7106-1.4166-1.2942-2.2402-1.2942H7.2725c-.819 0-1.8308.5836-2.2402 1.2942L.307 10.7058c-.4095.7106-.4095 1.873 0 2.5837l4.7252 8.189c.4094.7107 1.4166 1.2943 2.2402 1.2943h9.455c.819 0 1.826-.5836 2.2402-1.2942l4.7252-8.189c.4095-.7107.4095-1.8732 0-2.5838zM10.9763 5.7547c0-.5365.4377-.9742.9742-.9742s.9742.4377.9742.9742v5.8217c0 .5366-.4377.9742-.9742.9742s-.9742-.4376-.9742-.9742zm.9742 12.4294c-3.6427 0-6.6077-2.965-6.6077-6.6077.0047-2.0896.993-4.0521 2.6685-5.304a.8657.8657 0 0 1 1.2142.1788.8657.8657 0 0 1-.1788 1.2143c-2.1602 1.6048-2.612 4.6592-1.0072 6.8194 1.6049 2.1603 4.6593 2.612 6.8195 1.0072 1.2378-.9177 1.9673-2.372 1.9673-3.9157a4.8972 4.8972 0 0 0-1.9861-3.925c-.386-.2824-.466-.8284-.1836-1.2143.2824-.386.8283-.466 1.2143-.1835 1.6895 1.2471 2.6826 3.2238 2.6873 5.3228 0 3.6474-2.965 6.6077-6.6077 6.6077z' },
  };
  const TOOLS = [
    // label, icon, landing x %, landing y %, hidden on narrow screens
    ['Spring Boot', 'springboot', 12, 24],
    ['Apache Maven', 'apachemaven', 88, 24],
    ['Eclipse Temurin', 'eclipseadoptium', 17, 50],
    ['JUnit 5', 'junit5', 83, 50],
    ['OpenJDK', 'openjdk', 9, 75, true],
    ['Apache Tomcat', 'apachetomcat', 91, 75, true],
    ['Spring MVC', 'spring', 22, 90],
    ['Maven Central', 'sonatype', 78, 90],
  ];

  /* ---------- timeline helpers ---------- */
  let pending = [], anims = [], held = [], paused = false, ambient = false, steamLife = 0, particles = [], visible = true, raf = 0;
  const arm = job => { job.at = performance.now(); job.id = setTimeout(() => { job.done = true; job.fn(); }, job.ms); };
  const later = (ms, fn) => { const job = { fn, ms }; pending.push(job); if (!paused) arm(job); };
  const play = (el, keyframes, { duration, delay = 0, easing = 'linear', fill = 'both' }) => {
    const a = el.animate(keyframes, { duration, delay, easing, fill });
    anims.push(a);
    if (paused) { a.pause(); held.push(a); }
    return a;
  };
  const rand = (a, b) => a + Math.random() * (b - a);
  // Geometry relative to the hero, which is also the canvas and chip coordinate space.
  const box = el => {
    const r = el.getBoundingClientRect(), h = hero.getBoundingClientRect();
    return { x: r.left - h.left + r.width / 2, y: r.top - h.top + r.height / 2, w: r.width, h: r.height };
  };

  /* ---------- embers ---------- */
  function sizeCanvas() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = hero.clientWidth * dpr; canvas.height = hero.clientHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function burst(n, { spread = 55, min = 400, max = 1200, gravity = 1300, life = [0.8, 1.9], size = [1.2, 3.6] } = {}) {
    const rim = box($('#rim'));
    for (let i = 0; i < n; i++) {
      const angle = (-90 + rand(-spread, spread)) * Math.PI / 180;
      const speed = rand(min, max) * Math.min(1.2, innerHeight / 900);
      particles.push({
        x: rim.x + rand(-rim.w * 0.35, rim.w * 0.35), y: rim.y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        t: 0, life: rand(...life), r: rand(...size), g: gravity,
      });
    }
  }
  function burstAt(el, n) {
    const c = box(el);
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(40, 160);
      particles.push({ x: c.x, y: c.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, t: 0, life: rand(0.4, 0.9), r: rand(0.8, 1.8), g: 300 });
    }
  }
  let last = performance.now(), emitAcc = 0;
  function tick(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    ctx.clearRect(0, 0, hero.clientWidth, hero.clientHeight);
    ctx.globalCompositeOperation = 'lighter';
    if (ambient) {
      emitAcc += dt * 9;
      while (emitAcc > 1) { emitAcc--; burst(1, { spread: 14, min: 60, max: 170, gravity: -30, life: [1.4, 2.6], size: [0.8, 2] }); }
    }
    particles = particles.filter(p => (p.t += dt) < p.life);
    for (const p of particles) {
      p.vy += p.g * dt; p.vx *= 1 - 0.6 * dt; p.vy *= 1 - 0.25 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const heatLeft = 1 - p.t / p.life;
      const color = heatLeft > 0.85 ? '255,236,190' : heatLeft > 0.5 ? '255,150,50' : '255,70,30';
      ctx.fillStyle = `rgba(${color},${0.1 * heatLeft})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(${color},${Math.min(1, heatLeft * 1.4)})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    // The steam settles after the reveal, then keeps drifting from its base like rising heat.
    if (steamLife > 0) {
      steamLife += dt;
      const settle = Math.max(0, 1 - steamLife / 1.4), rise = Math.min(1, steamLife / 1.4);
      disp.setAttribute('scale', (6 + 30 * settle * settle).toFixed(1));
      noise.setAttribute('baseFrequency', `0.011 ${(0.03 + Math.sin(steamLife * 1.3) * 0.004).toFixed(4)}`);
      const lean = (Math.sin(steamLife * 0.9) * 4 + Math.sin(steamLife * 2.3 + 1) * 1.5) * rise;
      const stretch = 1 + Math.sin(steamLife * 1.6) * 0.025 * rise;
      sway.style.transform = `skewX(${lean.toFixed(2)}deg) scaleY(${stretch.toFixed(4)})`;
    }
    schedule();
  }
  // Only animate while the hero is on screen and the tab is visible.
  const schedule = () => { if (!reduce && !raf && visible && !document.hidden) raf = requestAnimationFrame(tick); };

  /* ---------- tool chips ---------- */
  function makeChip([label, icon, px, py, optional], state) {
    const chip = document.createElement('div');
    chip.className = `chip ${state}` + (optional ? ' optional' : '');
    chip.dataset.px = px; chip.dataset.py = py;
    chip.style.setProperty('--brand', ICONS[icon].color);
    chip.style.setProperty('--bob', rand(4.5, 7.5).toFixed(2) + 's');
    chip.innerHTML = `<div class="inner"><span class="tile"><svg viewBox="0 0 24 24"><path d="${ICONS[icon].d}"/></svg></span><b>${label}</b></div>`;
    chipsLayer.append(chip);
    return chip;
  }
  // A percentage of the hero, nudged inward so a chip never hangs off an edge.
  function placeChip(chip) {
    const W = hero.clientWidth, H = Math.min(hero.clientHeight, Math.max(innerHeight, 560));
    const w = chip.offsetWidth || 120, h = chip.offsetHeight || 32, pad = 12;
    const x = Math.min(Math.max(W * chip.dataset.px / 100, w / 2 + pad), W - w / 2 - pad);
    const y = Math.min(Math.max(H * chip.dataset.py / 100, h / 2 + 72), H - h / 2 - pad);
    chip.style.left = x + 'px'; chip.style.top = y + 'px';
    return { x, y };
  }
  function launchChips(delay) {
    const rim = box($('#rim'));
    TOOLS.forEach((tool, i) => {
      const chip = makeChip(tool, 'hot');
      const { x: tx, y: ty } = placeChip(chip);
      const sx = rim.x + rand(-20, 20) - tx, sy = rim.y - ty;   // start, relative to the landing spot
      const apex = Math.min(rim.y, ty) - rand(140, 300) - ty;     // peak height, relative
      const cy = 2 * apex - sy / 2;                                // quadratic control so the curve peaks near apex
      const spin = rand(-160, 160), endTilt = rand(-4, 4);
      const frames = [];
      for (let k = 0; k <= 20; k++) {
        const t = k / 20, u = 1 - t, y = u * u * sy + 2 * u * t * cy;
        frames.push({
          transform: `translate(-50%,-50%) translate(${(u * sx).toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(spin * u + endTilt * t).toFixed(1)}deg) scale(${(0.35 + 0.65 * Math.min(1, t * 1.6)).toFixed(3)})`,
          opacity: t < 0.08 ? t / 0.08 : 1,
        });
      }
      const d = rand(1050, 1500), at = delay + i * 45;
      play(chip, frames, { duration: d, delay: at, easing: 'cubic-bezier(.15,.55,.35,1)' });
      later(at + d, () => { chip.classList.remove('hot'); chip.classList.add('landed'); burstAt(chip, 10); });
    });
  }
  function landChips() {
    if (chipsLayer.children.length) return;
    TOOLS.forEach(tool => { const chip = makeChip(tool, 'landed'); chip.style.transform = 'translate(-50%,-50%)'; placeChip(chip); });
  }

  /* ---------- the sequence ---------- */
  const root = document.documentElement;
  // Off screen or in a background tab, the whole sequence holds still: animations, timers and the bobbing chips.
  function hold(next) {
    if (next === paused) return;
    paused = next;
    root.classList.toggle('hero-paused', paused);
    for (const job of pending) {
      if (job.done) continue;
      if (paused) { clearTimeout(job.id); job.ms = Math.max(0, job.ms - (performance.now() - job.at)); } else arm(job);
    }
    if (paused) { held = anims.filter(a => a.playState === 'running'); held.forEach(a => a.pause()); } else { held.forEach(a => a.play()); held = []; }
  }
  function reset() {
    pending.forEach(job => clearTimeout(job.id)); pending = [];
    anims.forEach(a => a.cancel()); anims = []; held = [];
    chipsLayer.replaceChildren(); particles = []; ambient = false; steamLife = 0;
    sway.style.transform = ''; disp.setAttribute('scale', '0');
    for (const el of [wipe, pG, mG, lava, heat]) el.removeAttribute('style');
  }

  // inPlace: replay the eruption around the settled mark without hiding the page.
  function erupt(inPlace) {
    reset();
    root.classList.add('hero-running');
    if (!inPlace) {
      root.classList.remove('hero-done');
      // Start with only the J, large and centred in the first screen.
      const m = mark.getBoundingClientRect(), anchor = box($('#anchor')), h = hero.getBoundingClientRect();
      const scale = Math.min(2.6, (Math.min(innerHeight, hero.clientHeight) * 0.74) / (m.height * 830 / 863));
      mark.style.transformOrigin = `${anchor.x - (m.left - h.left)}px ${anchor.y - (m.top - h.top)}px`;
      const start = `translate(${hero.clientWidth / 2 - anchor.x}px, ${Math.min(innerHeight, hero.clientHeight) / 2 - anchor.y}px) scale(${scale})`;
      play(mark, [
        { transform: start, offset: 0 },
        { transform: start, offset: 0.74, easing: 'cubic-bezier(.65,0,.2,1)' },
        { transform: 'none', offset: 1 },
      ], { duration: 3700 });
      play(jIn, [{ opacity: 0, transform: 'translateY(90px)' }, { opacity: 1, transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }

    // 0.6s – rumble and a growing glow in the crater
    const shake = [];
    for (let k = 0; k <= 36; k++) {
      const a = 1 + 9 * Math.pow(k / 36, 1.6);
      shake.push({ transform: `translate(${rand(-a, a).toFixed(1)}px, ${rand(-a, a * 0.4).toFixed(1)}px)` });
    }
    shake.push({ transform: 'none' });
    play(jShake, shake, { duration: 950, delay: 600 });
    play(lava, [{ opacity: 0, transform: 'scale(.3, .6)' }, { opacity: 0.9, transform: 'scale(1)' }], { duration: 950, delay: 600, easing: 'ease-in' });
    play(j, [
      { transform: 'none' },
      { transform: 'scale(1.04, .93)', offset: 0.8, easing: 'cubic-bezier(.3,0,.2,1)' },
      { transform: 'scale(.97, 1.07)', offset: 0.88 },
      { transform: 'none' },
    ], { duration: 1500, delay: 400 });
    later(950, () => burst(8, { min: 200, max: 420, life: [0.5, 0.9] }));
    later(1250, () => burst(14, { min: 250, max: 520, life: [0.5, 1] }));

    // 1.55s – eruption
    later(1550, () => {
      const rim = box($('#rim'));
      for (const el of [heat, flash]) { el.style.setProperty('--fx', rim.x + 'px'); el.style.setProperty('--fy', rim.y + 'px'); }
      burst(240);
      burst(60, { spread: 20, min: 900, max: 1600, life: [1, 1.8], size: [1.5, 4.2] });
    });
    play(flash, [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0 }], { duration: 900, delay: 1550, easing: 'ease-out' });
    play(heat, [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0.35 }], { duration: 2600, delay: 1500, easing: 'ease-out' });
    play(lava, [{ opacity: 0.9, transform: 'scale(1)' }, { opacity: 1, transform: 'scale(1.9, 2.4)', offset: 0.2 }, { opacity: 0.45, transform: 'scale(1.05)' }],
      { duration: 1800, delay: 1550, easing: 'ease-out' });
    const quake = [];
    for (let k = 0; k <= 14; k++) { const a = 10 * (1 - k / 14); quake.push({ transform: `translate(${rand(-a, a).toFixed(1)}px, ${rand(-a, a).toFixed(1)}px)` }); }
    play(content, quake, { duration: 520, delay: 1550, fill: 'none' });
    play(mark, [{ filter: 'drop-shadow(0 0 0 rgba(255,90,30,0))' }, { filter: 'drop-shadow(0 -10px 28px rgba(255,100,30,.9))', offset: 0.15 }, { filter: 'drop-shadow(0 0 0 rgba(255,90,30,0))' }],
      { duration: 2200, delay: 1450, fill: 'none' });
    launchChips(1580);

    // 2.25s – the red steam curls up out of the cup
    play(wipe, [{ transform: 'translateY(880px)' }, { transform: 'none' }], { duration: 1500, delay: 2250, easing: 'cubic-bezier(.25,.6,.3,1)' });
    later(2250, () => { steamLife = 0.0001; ambient = true; });

    if (inPlace) { later(3800, () => root.classList.remove('hero-running')); return; }
    // 3.25s – p and m pop in while the mark glides into place
    play(pG, [{ opacity: 0, transform: 'translate(-60px, 40px) scale(.55)' }, { opacity: 1, transform: 'translate(0, -16px) scale(1.06)', offset: 0.6 }, { opacity: 1, transform: 'none' }],
      { duration: 650, delay: 3250, easing: 'cubic-bezier(.2,.7,.3,1)' });
    play(mG, [{ opacity: 0, transform: 'translate(90px, 40px) scale(.55)' }, { opacity: 1, transform: 'translate(0, -16px) scale(1.06)', offset: 0.6 }, { opacity: 1, transform: 'none' }],
      { duration: 650, delay: 3380, easing: 'cubic-bezier(.2,.7,.3,1)' });
    // 3.75s – headline, install and calls to action
    later(3750, () => { root.classList.add('hero-done'); root.classList.remove('hero-running'); });
  }

  function settle() {
    // Reduced motion and "skip": jump to the settled layout.
    ambient = !reduce; steamLife = reduce ? 0 : steamLife || 2;
    disp.setAttribute('scale', reduce ? '0' : '6');
    wipe.style.transform = 'none';
    pG.style.opacity = mG.style.opacity = 1;
    lava.style.transform = 'scale(1.05)'; lava.style.opacity = 0.45;
    heat.style.opacity = 0.35;
    landChips();
    root.classList.add('hero-done', 'hero-skipped');
    root.classList.remove('hero-running');
  }

  function skip() {
    if (!root.classList.contains('hero-running')) return;
    // Jobs can schedule more jobs (chip landings), so drain until nothing is left.
    for (let jobs; (jobs = pending.filter(job => !job.done)).length;) {
      pending = [];
      jobs.forEach(job => { clearTimeout(job.id); job.done = true; job.fn(); });
    }
    anims.forEach(a => { try { a.finish(); } catch {} });
    held = [];
    particles = [];
    settle();
  }

  /* ---------- wiring ---------- */
  // The mark is a button: during the intro it skips, afterwards it replays. Its own key and pointer events never skip.
  const replay = mark.closest('.replay');
  const skipUnlessReplay = e => { if (!replay?.contains(e.target)) skip(); };
  hero.addEventListener('pointerdown', e => { if (!e.target.closest('a, button, code')) skip(); });
  for (const type of ['wheel', 'touchmove']) addEventListener(type, skip, { passive: true });
  addEventListener('keydown', skipUnlessReplay, { passive: true });
  if (replay) {
    replay.disabled = reduce;
    replay.addEventListener('click', () => { if (root.classList.contains('hero-running')) skip(); else if (!reduce) erupt(true); });
  }
  addEventListener('resize', () => { sizeCanvas(); chipsLayer.querySelectorAll('.chip').forEach(placeChip); });
  const sync = () => { hold(!visible || document.hidden); schedule(); };
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(hero);
  document.addEventListener('visibilitychange', sync);

  sizeCanvas();
  const start = () => {
    let seen = false;
    try { seen = sessionStorage.getItem('jpm-hero') === '1'; sessionStorage.setItem('jpm-hero', '1'); } catch {}
    // The inline 8s fallback may already have revealed the page; never hide it again.
    clearTimeout(window.heroFallback);
    if (reduce || seen || scrollY > 40 || root.classList.contains('hero-done')) settle(); else erupt(false);
    schedule();
  };
  const ready = () => document.fonts.ready.then(() => requestAnimationFrame(start));
  document.readyState === 'complete' ? ready() : addEventListener('load', ready);
})();
