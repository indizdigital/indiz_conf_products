<?php
namespace Indiz\Products\Controller;

use TYPO3\CMS\Extbase\Mvc\Controller\ActionController;
use Indiz\Products\Services\Mailer;
use TYPO3\CMS\Core\Utility\GeneralUtility;
use TYPO3\CMS\Core\Database\Connection;
use TYPO3\CMS\Core\Database\ConnectionPool;
use Indiz\Products\Domain\Repository\ProductRepository;
use Indiz\Products\Domain\Repository\ProductelementRepository;
use Indiz\Products\Domain\Repository\CategoryRepository;
use Indiz\Products\Domain\Repository\OrderRepository;
use Indiz\Products\Domain\Repository\TagRepository;
use Indiz\Products\Domain\Model\Order;
use TYPO3\CMS\Extbase\Persistence\Generic\PersistenceManager;
use TYPO3\CMS\Core\MetaTag\MetaTagManagerRegistry;


class ProductController extends ActionController
{
    public function __construct(
        protected readonly ProductRepository $productRepository,
        protected readonly CategoryRepository $categoryRepository,
        protected readonly TagRepository $tagRepository,
        protected readonly ProductelementRepository $productElementRepository,
        protected readonly OrderRepository $orderRepository,
        protected readonly Mailer $mailer,
        private readonly PersistenceManager $persistenceManager
    ) {}

    public function filterAction(): \Psr\Http\Message\ResponseInterface
    {
        $allowed = ['categories', 'tags', 'searchquery', 'pagesize', 'page','view','sorting'];
        $filter = [];
        foreach ($allowed as $key) {
            if ($this->request->hasArgument($key)) {
                $filter[$key] = $this->request->getArgument($key);
            }
        }
        
        $feUser = $this->request->getAttribute('frontend.user');
        $feUser->setKey('ses', 'productFilter', $filter);
        $feUser->storeSessionData();

        return $this->redirect('index');
    }

    public function indexAction(): \Psr\Http\Message\ResponseInterface
    {
        $this->view->assign("categories",$this->categoryRepository->findAll());
        $this->view->assign("tags",$this->tagRepository->findAll());

        // Merge session filter as base; direct request arguments override
        $sessionFilter = $this->request->getAttribute('frontend.user')->getKey('ses', 'productFilter') ?? [];
        $this->request->getAttribute('frontend.user')->setKey('ses', 'productFilter',[]);
        $getArg = function (string $key, mixed $default = null) use ($sessionFilter) {
            if ($this->request->hasArgument($key)) {
                return $this->request->getArgument($key);
            }
            return $sessionFilter[$key] ?? $default;
        };

        $pagesize    = (int) $getArg('pagesize', 12);
        
        if(!$pagesize){
            $pagesize = 12;
        }
        $page        = (int) $getArg('page', 0);
        $searchquery = $getArg('searchquery', '');
        $categories  = $getArg('categories', []);
        $tags        = $getArg('tags', []);
        $sorting        = $getArg('sorting', 'ASC');
        $view        = $getArg('view', "box");

        $this->view->assign("view",$view);
        $this->view->assign("sorting",$sorting);

        if ($searchquery) {
            $this->view->assign('searchquery', $searchquery);
        }

        $productsallcount = $this->productRepository->countAll();
        $this->view->assign('productsallcount', $productsallcount);
        $this->view->assign('currentpage', $page);

        // Singular 'category' comes from the URL route enhancer; normalise into the array used everywhere else
        if ($this->request->hasArgument("category") && !empty($this->request->getArgument("category"))) {
            $this->setCategoryMeta($this->request->getArgument("category"));
            $categories = [(int)$this->request->getArgument("category")];
            $this->view->assign("selectedCategories", array_flip($categories));
            $this->view->assign('products', $this->productRepository->findByAttributes($categories, [], $searchquery, $page, $pagesize,$sorting));
            $productscount = $this->productRepository->findByAttributes($categories, [], $searchquery);
            $this->view->assign('productscount', $productscount);
             $this->view->assign('pages', array_fill(0, ceil($productscount / $pagesize), 1));
            return $this->htmlResponse();
        }

        if (!empty($categories) || !empty($tags)) {
            if (!empty($categories)) {
                $this->view->assign("selectedCategories", array_flip((array)$categories));

                if(count($categories)){
                    $this->setCategoryMeta($categories[0]);
                }
            }
            if (!empty($tags)) {
                $this->view->assign("selectedTags", array_flip((array)$tags));
            }

            $this->view->assign('products', $this->productRepository->findByAttributes($categories, $tags, $searchquery, $page, $pagesize,$sorting));
            $productscount = $this->productRepository->findByAttributes($categories, $tags, $searchquery);
        } elseif ($searchquery) {
            $this->view->assign('products', $this->productRepository->findByAttributes([], [], $searchquery, $page, $pagesize,$sorting));
            $this->view->assign("selectedCategories", []);
            $productscount = $this->productRepository->findByAttributes([], [], $searchquery);
        } else {
            $this->view->assign('products', $this->productRepository->findByAttributes([], [], "", $page, $pagesize,$sorting));
            $this->view->assign("selectedCategories", []);
            $productscount = $this->productRepository->findByAttributes([], [], "");
        }
        $this->view->assign('pages', array_fill(0, ceil($productscount / $pagesize), 1));
        $this->view->assign('productscount', $productscount);
        $this->view->assign('pagesize', $pagesize);

        return $this->htmlResponse();
    }

    /**
     * Lists all AI products (rendertype "ai") as a price table.
     * Filtering, sorting and the list/grid switch happen client-side in the template.
     */
    public function aiListAction(): \Psr\Http\Message\ResponseInterface
    {
        $products = $this->productRepository->findBy(
            ['rendertype' => 'ai'],
            ['name' => \TYPO3\CMS\Extbase\Persistence\QueryInterface::ORDER_ASCENDING]
        );

        // Only offer categories and capabilities (model type filter) used by at least one AI product
        $categories = [];
        $used = [];
        foreach ($products as $product) {
            foreach ($product->getCategories() as $category) {
                $categories[$category->getUid()] = $category;
            }
            foreach ($product->getCapabilitiesList() as $code) {
                $used[$code] = true;
            }
        }
        // Fixed display order, same as the TCA items
        $capabilities = array_values(array_filter(
            ['llm', 'image', 'audio', 'embedding', 'reranking', 'decision', 'plattform'],
            fn(string $code) => isset($used[$code])
        ));

        $this->view->assignMultiple([
            'products' => $products,
            'productscount' => $products->count(),
            'categories' => array_values($categories),
            'capabilities' => $capabilities,
            'aiForm' => $this->getAiFormData(),
        ]);

        return $this->htmlResponse();
    }

    /**
     * "Erstgespräch vereinbaren" form on its own (plugin Consulting), rendered by the
     * ndz/consultation content block through lib.consultingForm. Submits to aiOrderAction.
     */
    public function consultingAction(): \Psr\Http\Message\ResponseInterface
    {
        $aiForm = $this->getAiFormData();
        // Team member chosen in the content block (f:cObject data="{member: …}"): receives the request
        $contentObject = $this->request->getAttribute('currentContentObject');
        $member = (int)($contentObject?->data['member'] ?? 0);
        if ($member > 0 && $this->getMemberEmail($member) !== '') {
            $aiForm['member'] = $member;
        }
        $this->view->assign('aiForm', $aiForm);
        return $this->htmlResponse();
    }

    /** Column of tx_ndz_teammember that holds the member's e-mail address */
    private const MEMBER_EMAIL_FIELD = 'email';

    /**
     * E-mail of a visible team member (tx_ndz_teammember), '' if there is none or it is not valid.
     * The uid comes from the form, so only addresses of existing, visible team members can be targeted.
     */
    private function getMemberEmail(int $uid): string
    {
        if ($uid <= 0) {
            return '';
        }
        $queryBuilder = GeneralUtility::makeInstance(ConnectionPool::class)->getQueryBuilderForTable('tx_ndz_teammember');
        $email = $queryBuilder
            ->select(self::MEMBER_EMAIL_FIELD)
            ->from('tx_ndz_teammember')
            ->where($queryBuilder->expr()->eq('uid', $queryBuilder->createNamedParameter($uid, Connection::PARAM_INT)))
            ->executeQuery()
            ->fetchOne();
        $email = trim((string)$email);
        return GeneralUtility::validEmail($email) ? $email : '';
    }

    /**
     * Options and state of the consulting form (Partials/ConsultingForm.html).
     * "sent" / "error" are set by the redirect at the end of aiOrderAction.
     */
    private function getAiFormData(): array
    {
        $formSent = $this->request->hasArgument('sent');
        $formError = $this->request->hasArgument('error');
        return [
            'anreden' => self::AI_FORM_ANREDEN,
            'themen' => self::AI_FORM_THEMEN,
            'formen' => self::AI_FORM_FORMEN,
            'zeiten' => array_combine(self::AI_FORM_ZEITEN, array_map(fn($z) => $z . ' Uhr', self::AI_FORM_ZEITEN)),
            'sent' => $formSent,
            'error' => $formError,
            'open' => $formSent || $formError,
        ];
    }

    /**
     * Short teaser list of AI products (rendertype "ai"), e.g. the "Large Language Models" block.
     * Optional plugin settings: settings.category (category uid) and settings.limit (max. entries).
     */
    public function aiListShortAction(): \Psr\Http\Message\ResponseInterface
    {
        $products = $this->productRepository->findBy(
            ['rendertype' => 'ai'],
            ['name' => \TYPO3\CMS\Extbase\Persistence\QueryInterface::ORDER_ASCENDING]
        );

        $categoryUid = (int)($this->settings['category'] ?? 0);
        $limit = (int)($this->settings['limit'] ?? 0);
        
        $list = [];
        foreach ($products as $product) {
            if ($categoryUid) {
                $match = false;
                foreach ($product->getCategories() as $category) {
                    if ($category->getUid() === $categoryUid) {
                        $match = true;
                        break;
                    }
                }
                if (!$match) {
                    continue;
                }
            }
            $list[] = $product;
        }
        
        $total = count($list);
        if ($limit > 0) {
            $list = array_slice($list, 0, $limit);
        }

        $this->view->assignMultiple([
            'products' => $list,
            'productscount' => $total,
            'category' => $categoryUid ? $this->categoryRepository->findByUid($categoryUid) : null,
        ]);

        return $this->htmlResponse();
    }

    private const AI_FORM_ANREDEN = ['Frau', 'Herr', 'Keine Angabe'];
    private const AI_FORM_THEMEN = ['Cloud', 'KI', 'Managed Services', 'Entwicklung', 'Datenbanken', 'Security', 'Zusammenarbeit', 'Onboarding und Umzug', 'Partner Programm', 'Noch offen'];
    private const AI_FORM_FORMEN = ['Bei uns in Bern', 'Bei Ihnen', 'Video', 'Rückruf'];
    private const AI_FORM_ZEITEN = ['08.00', '08.30', '09.00', '09.30', '10.00', '10.30', '11.00', '11.30', '13.30', '14.00', '14.30', '15.00', '15.30', '16.00', '16.30'];

    /**
     * "Erstgespräch vereinbaren" form (AI list or ndz/consultation content block): sends the request
     * by mail (template Email/AiOrder) and redirects back to the page it came from, which then shows
     * the thank-you message.
     */
    public function aiOrderAction(): \Psr\Http\Message\ResponseInterface
    {
        $args = $this->request->getArguments();
        $text = fn(string $key): string => trim(strip_tags((string)($args[$key] ?? '')));
        // Back to the action that rendered the form: AiList plugin -> aiList, Consulting plugin -> consulting
        // and to its form (id of the section in Partials/ConsultingForm.html)
        $isConsulting = $this->request->getPluginName() === 'Consulting';
        $backAction = $isConsulting ? 'consulting' : 'aiList';
        $backSection = $isConsulting ? 'erstgespraech' : 'kontaktformular';
        $back = function (string $state) use ($backAction, $backSection): \Psr\Http\Message\ResponseInterface {
            $uri = $this->uriBuilder->reset()->setSection($backSection)->uriFor($backAction, [$state => 1]);
            return $this->redirectToUri($uri);
        };

        // Honeypot: humans never see or fill this field
        if ($text('website') !== '') {
            return $back('sent');
        }

        $themen = array_values(array_intersect(self::AI_FORM_THEMEN, (array)($args['thema'] ?? [])));
        $form = in_array($text('gespraech'), self::AI_FORM_FORMEN, true) ? $text('gespraech') : '';
        $zeit = in_array($text('zeit'), self::AI_FORM_ZEITEN, true) ? $text('zeit') : '';
        $datum = '';
        $date = \DateTime::createFromFormat('!Y-m-d', $text('datum'));
        if ($date && $date > new \DateTime('today') && (int)$date->format('N') <= 5) {
            $datum = $date->format('d.m.Y');
        }

        $data = [
            'anrede' => in_array($text('anrede'), self::AI_FORM_ANREDEN, true) ? $text('anrede') : '',
            'vorname' => $text('vorname'),
            'nachname' => $text('nachname'),
            'firma' => $text('firma'),
            'email' => $text('email'),
            'telefon' => $text('telefon'),
            'modell' => $text('modell'),
            'themen' => implode(', ', $themen),
            'gespraech' => $form,
            'termin' => trim($datum . ($zeit ? ', ' . $zeit . ' Uhr' : '')),
            'anliegen' => $text('anliegen'),
            'newsletter' => !empty($args['newsletter']),
        ];

        $valid = $data['vorname'] !== ''
            && $data['nachname'] !== ''
            && GeneralUtility::validEmail($data['email'])
            && $themen !== []
            && !empty($args['datenschutz'])
            && ($form !== 'Rückruf' || $data['telefon'] !== '');
        if (!$valid) {
            return $back('error');
        }

        // The team member chosen in the ndz/consultation content block, else the general address
        $receiver = $this->getMemberEmail((int)($args['member'] ?? 0)) ?: "info@stepping-stone.ch";
        if ($_SERVER["HTTP_HOST"] == "wwwtest.stepping-stone.ch" && $data['email'] == "tech@indiz.digital") {
            $receiver = "kontakt@indiz.digital";
        }
        
        $subject = 'Anfrage Beratung und Test' . ($data['modell'] !== '' ? ': ' . $data['modell'] : '');

        // The customer gets a copy (cc), like in orderAction
        $this->mailer->send($receiver, $data['email'], '', $subject, 'AiOrder', ['request' => $data]);

        return $back('sent');
    }

    public function setCategoryMeta($cat){
        $c_category = $this->categoryRepository->findByUid($cat);

        if ($c_category->getDescription()) {
            $manager = GeneralUtility::makeInstance(MetaTagManagerRegistry::class)
                ->getManagerForProperty('description');
            $manager->addProperty('description', strip_tags($c_category->getDescription()), [], true);
        }
    }

    /**
     * @param \Indiz\Products\Domain\Model\Product $product
     */	
    public function showAction(\Indiz\Products\Domain\Model\Product $product): \Psr\Http\Message\ResponseInterface
    {
        $description = $product->getDescription();
        if ($description) {
            $manager = GeneralUtility::makeInstance(MetaTagManagerRegistry::class)
                ->getManagerForProperty('description');
            $manager->addProperty('description', strip_tags($description), [], true);
        }

        $honey = md5("honeypot4evasecure".time())   ;
        $this->view->assign("honey",$honey);
        $feUser = $this->request->getAttribute('frontend.user');
        $feUser->setKey('ses', 'product_honey', $honey);

        $this->view->assign('product', $product);
        return $this->htmlResponse();
    }

    /**
     *	import a csv and create products
    */	
    public function importAction(): \Psr\Http\Message\ResponseInterface
    {
        $uploadedFiles = $this->request->getUploadedFiles();
        if(true){
            $tags = ["Agentic AI","AI","Artificial Intelligence","Automation","Audio","Backup","CaaS","Chat","CM","CMS","Completions","CRM","DBaaS","Dedicated","Development","DNSaaS","Embeddings","GPU","IaaS","Kubernetes","LBaaS","LLM","LLMaaS","Managed","Managed Service","OpenAI API","PaaS","Rerank","SaaS","Shared","Storage","Transcriptions"];
            foreach($tags as $tag){
                $tagObj = new \Indiz\Products\Domain\Model\Tag();
                $tagObj->setName($tag);
                $tagObj->setPid(2);
            $this->tagRepository->add($tagObj);
            }
        }
        
        
        if (isset($uploadedFiles['csvFile']) && !empty($uploadedFiles['csvFile'])) {
            $file = $uploadedFiles['csvFile'];
            $csvPath = $file->getTemporaryFileName();
            $handle = fopen($csvPath, 'r');
            if ($handle !== false) {
                while (($data = fgetcsv($handle, 1000, ';')) !== false) {
                    $product = new \Indiz\Products\Domain\Model\ProductElement();
                    $product->setName($data[0]);
                    $product->setPrice((float)$data[1]);
                    $product->setUnit($data[2]);
                    $product->setPid(2);
                    $this->productElementRepository->add($product);
                }
                
                fclose($handle);
                //$this->persistenceManager->persistAll();
            }
        }
        
        return $this->htmlResponse();
    }
    /**
     * send a mail with selected product
     * @param Order $order
     */
    public function orderAction(Order $order): \Psr\Http\Message\ResponseInterface
    {
        $cc = $order->getEmail();
        $order->setPid($this->settings["orderpid"]);

        $feUser = $this->request->getAttribute('frontend.user');
        $honey = $feUser->getKey('ses', 'product_honey');
        $feUser->setKey('ses', 'product_honey',"");

        if(!$this->request->hasArgument($honey)){
            return $this->redirect("index");
            if(strlen($this->request->getArgument($honey))){
            return $this->redirect("index");
            }
        }
        
        $receiver = "info@stepping-stone.ch";
        if($_SERVER["HTTP_HOST"] == "wwwtest.stepping-stone.ch" && $cc == "tech@indiz.digital"){
            $receiver = "kontakt@indiz.digital";
        }
        
        $bcc = "";
        $packageelements = $this->request->hasArgument("packageelements")?$this->request->getArgument("packageelements"):[];
        
        if ($order->getProductUid()) {
            $product = $this->productRepository->findByUid($order->getProductUid());
            $vars['product'] = $product;
            $vars['order'] = $order;
            
            if($order->getPackageUid() && isset($packageelements[$order->getPackageUid()])){
                $vars['packageelements'] = $packageelements[$order->getPackageUid()];
                $vars['rendertype'] = "packages";
            }else{
                $vars['packageelements'] = $packageelements;
                $vars['rendertype'] = "personalised";
            }
            
           // echo $order->getPackageUid();
           // print_r($vars['packageelements']);
            $order->setData(json_encode($vars['packageelements']));
            
            $this->orderRepository->add($order);
            $this->persistenceManager->persistAll();
        
            // Assuming you have a method to find package by uid, e.g., in ProductRepository or a PackageRepository
             if ($product) {
                
                if($order->getOrdertype()){
                    $template = "Order";
                    $subject = \TYPO3\CMS\Extbase\Utility\LocalizationUtility::translate('tx_products_domain_model_product.order_for', 'products')." " . $order->getOrdername();
                }else{
                    
                    $template = "DiscussOrder";
                    $subject = \TYPO3\CMS\Extbase\Utility\LocalizationUtility::translate('tx_products_domain_model_product.discuss_config', 'products')." " . $order->getOrdername();
                }
                
                
                $this->mailer->send($receiver,$cc,$bcc,$subject,$template, $vars);
                $message = 'Mail sent successfully.';
            } else {
                $message =  'Package not found.';
            }
        } else {
            $message =  'No package selected.';
        }
        
        return $this->redirect("finish",NULL,NULL,["order"=>$order->getUid(),"message"=>urlencode($message)]);
    }

    /**
     * @param Order $order
     * @param string $message
     */
    public function finishAction(Order $order,$message){
        $this->view->assign('order', $order);
        return $this->htmlResponse();
    }

    public function createOrder($vars): void
    {
        // Here you would typically create an Order object and persist it to the database
        // For example:
        
        /*$order = new \Indiz\Products\Domain\Model\Order();
        $order->setPid($this->settings["orderpid"]);
        $order->setOrdername($vars['ordername']);
        $order->setName($vars['name']);
        $order->setEmail($vars['email']);
        $order->setStreet($vars['street']);
        $order->setPostalcode($vars['postalcode']);
        $order->setCity($vars['city']);
        $order->setCountry($vars['country']);
        $order->setCompany($vars['company']);
        $order->setPackageUid(isset($vars['package_uid']) ? $vars['package_uid'] : 0);
        $order->setProductUid($vars['product_uid']);*/
        $this->orderRepository->add($order);
        
    }
}
